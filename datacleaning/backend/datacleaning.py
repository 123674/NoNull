import json
import re
from pathlib import Path

import pandas as pd
from rapidfuzz import process

from loadingdata import loadDataViaCSV, splitUrlAndFile, loadDataViaKaggle
from reporter import Reporter

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"
CLEANED_DIR = BASE_DIR / "cleaned"

TRUE_VALUES = {"true", "t", "yes", "y", "1", "on"}
FALSE_VALUES = {"false", "f", "no", "n", "0", "off"}
UNIT_FACTORS = {"k": 1_000, "m": 1_000_000, "b": 1_000_000_000}


def get_unit_token(value):
    """Return the non-numeric unit text, preserving currency symbols."""
    if pd.isna(value):
        return ""
    text = str(value).strip()
    if not re.search(r"\d", text):
        return ""
    text = re.sub(r"(?<=\d)\s*[kKmMbB]$", "", text)
    return re.sub(r"[0-9\s,()+.\-]", "", text).casefold()


def df_to_json(part):
    return {
        "columns": [str(col) for col in part.columns],
        "rows": json.loads(part.to_json(orient="values", date_format="iso")),
    }


def df_info(df):
    return [
        {
            "name": str(col),
            "dtype": str(df[col].dtype),
            "unique": int(df[col].nunique()),
            "non_null": int(df[col].notna().sum()),
            "nulls": int(df[col].isna().sum()),
        }
        for col in df.columns
    ]


def table_options(columns, rows, row_options, defaults=None):
    options = {"columns": columns, "rows": rows, "row_options": row_options}
    if defaults is not None:
        options["defaults"] = defaults
    return options


def answer_value(answer, row, column):
    """Read values returned by the UI table, whose keys replace spaces with underscores."""
    row_key = str(row).replace(" ", "_")
    col_key = str(column).replace(" ", "_")
    if not isinstance(answer, dict):
        return None
    row_answer = answer.get(row_key, {})
    if not isinstance(row_answer, dict):
        return None
    return row_answer.get(col_key)


async def drop_col(df, col, reporter, agent=2):
    df.drop(columns=[col], inplace=True)
    await reporter.report("progress", progress=f"Removed column '{col}'.", agent=agent)


def parse_number(value, factor=1.0):
    if pd.isna(value):
        return None
    text = str(value).strip()
    if not text:
        return None
    negative = text.startswith("(") and text.endswith(")")
    text = text.strip("()")
    suffix_match = re.search(r"(?<=\d)\s*([kKmMbB])$", text)
    suffix_factor = UNIT_FACTORS[suffix_match.group(1).lower()] if suffix_match else 1
    if suffix_match:
        text = text[:suffix_match.start()]
    unit = get_unit_token(text)
    if isinstance(factor, dict):
        factor = factor.get(unit, 1.0)
    # Remove currency symbols, commas, spaces, and other non-number characters.
    text = re.sub(r"[^0-9.+-]", "", text)
    if not text or text in {".", "+", "-"}:
        return None
    try:
        number = float(text) * suffix_factor * factor
        return -number if negative else number
    except ValueError:
        return None


def matches_conversion_rule(attribute_value, operator, comparison_value):
    if pd.isna(attribute_value):
        return False

    operator = str(operator).strip()
    if operator not in {"<", ">", "<=", ">=", "==", "!="}:
        return False

    left_number = parse_number(attribute_value)
    right_number = parse_number(comparison_value)
    if left_number is not None and right_number is not None:
        left, right = left_number, right_number
    else:
        if operator not in {"==", "!="}:
            return False
        left = str(attribute_value).strip().casefold()
        right = str(comparison_value).strip().casefold()

    return {
        "<": lambda: left < right,
        ">": lambda: left > right,
        "<=": lambda: left <= right,
        ">=": lambda: left >= right,
        "==": lambda: left == right,
        "!=": lambda: left != right,
    }[operator]()


def convert_column(series, target, factor=1.0, rules=None, dataframe=None):
    target = target.lower()
    if target in {"float", "int"}:
        rules = rules or []
        converted_values = []
        for row_index, value in series.items():
            unit = get_unit_token(value)
            row_factor = 1.0
            for rule in rules:
                attribute = str(rule.get("attribute", ""))
                if dataframe is None or attribute not in dataframe.columns:
                    continue
                if str(rule.get("unit", "")) != unit:
                    continue
                if not matches_conversion_rule(
                    dataframe.at[row_index, attribute],
                    rule.get("operator", "=="),
                    rule.get("match_category", ""),
                ):
                    continue
                try:
                    row_factor = float(rule.get("factor", 1.0))
                except (TypeError, ValueError):
                    row_factor = 1.0
                break
            converted_values.append(parse_number(value, row_factor * factor))

        converted = pd.Series(converted_values, index=series.index)
        numeric = pd.to_numeric(converted, errors="coerce")
        return numeric.round().astype("Int64") if target == "int" else numeric
    if target in {"string", "str"}:
        return series.astype("string")
    if target in {"bool", "boolean"}:
        def to_bool(value):
            if pd.isna(value):
                return pd.NA
            text = str(value).strip().lower()
            if text in TRUE_VALUES:
                return True
            if text in FALSE_VALUES:
                return False
            return pd.NA
        return series.map(to_bool).astype("boolean")
    if target in {"datetime", "date"}:
        return pd.to_datetime(series, errors="coerce")
    return series


def apply_derived_columns(df, rules):
    operators = {"+", "-", "*", "/", "<", ">", "<=", ">=", "==", "!="}
    for rule in rules:
        name = str(rule.get("name", "")).strip().lower()
        first_name = str(rule.get("column1", "")).strip()
        operator = str(rule.get("operator", "")).strip()
        second_value = str(rule.get("column2", "")).strip()

        if not name or not first_name or not second_value:
            raise ValueError("Each derived-column rule needs a name, Column 1, and Column 2 or value.")
        if name in df.columns:
            raise ValueError(f"Derived column '{name}' already exists. Choose a new name.")
        if first_name not in df.columns:
            raise ValueError(f"Column 1 '{first_name}' does not exist yet. Derived columns can only use existing columns and earlier derived columns.")
        if operator not in operators:
            raise ValueError(f"Operator '{operator}' is not supported.")

        left = df[first_name]
        if second_value in df.columns:
            right = df[second_value]
        else:
            right = second_value

        if operator in {"+", "-", "*", "/"}:
            left_numeric = pd.to_numeric(left, errors="coerce")
            if isinstance(right, pd.Series):
                right_numeric = pd.to_numeric(right, errors="coerce")
            else:
                try:
                    right_numeric = float(right)
                except ValueError as error:
                    raise ValueError(f"Arithmetic needs a numeric Column 2 or numeric value, got '{right}'.") from error

            if operator == "+":
                result = left_numeric + right_numeric
            elif operator == "-":
                result = left_numeric - right_numeric
            elif operator == "*":
                result = left_numeric * right_numeric
            elif isinstance(right_numeric, pd.Series):
                result = left_numeric.div(right_numeric.mask(right_numeric == 0))
            elif right_numeric == 0:
                result = pd.Series(float("nan"), index=df.index)
            else:
                result = left_numeric / right_numeric
            df[name] = result
            continue

        if isinstance(right, pd.Series):
            left_numeric = pd.to_numeric(left, errors="coerce")
            right_numeric = pd.to_numeric(right, errors="coerce")
            both_numeric = left.notna().eq(left_numeric.notna()).all() and right.notna().eq(right_numeric.notna()).all()
            if both_numeric:
                lhs, rhs = left_numeric, right_numeric
            else:
                lhs, rhs = left.astype("string"), right.astype("string")
        else:
            left_numeric = pd.to_numeric(left, errors="coerce")
            try:
                numeric_value = float(right)
                lhs, rhs = left_numeric, numeric_value
            except ValueError:
                lhs, rhs = left.astype("string"), str(right)

        comparisons = {
            "<": lambda: lhs < rhs,
            ">": lambda: lhs > rhs,
            "<=": lambda: lhs <= rhs,
            ">=": lambda: lhs >= rhs,
            "==": lambda: lhs == rhs,
            "!=": lambda: lhs != rhs,
        }
        df[name] = comparisons[operator]().astype("boolean")


def apply_column_bounds(df, bounds):
    keep = pd.Series(True, index=df.index)
    decisions = []
    for bound in bounds:
        column = str(bound.get("column", "")).strip()
        if column not in df.columns:
            continue
        lower_text = str(bound.get("lower", "")).strip()
        upper_text = str(bound.get("upper", "")).strip()
        lower = None if not lower_text or lower_text.casefold() in {"none", "null"} else parse_number(lower_text)
        upper = None if not upper_text or upper_text.casefold() in {"none", "null"} else parse_number(upper_text)
        if lower_text and lower is None and lower_text.casefold() not in {"none", "null"}:
            raise ValueError(f"Lower bound for '{column}' must be numeric or blank.")
        if upper_text and upper is None and upper_text.casefold() not in {"none", "null"}:
            raise ValueError(f"Upper bound for '{column}' must be numeric or blank.")
        if lower is not None and upper is not None and lower > upper:
            raise ValueError(f"Lower bound for '{column}' cannot be greater than its upper bound.")

        values = pd.to_numeric(df[column], errors="coerce")
        out_of_bounds = pd.Series(False, index=df.index)
        if lower is not None:
            out_of_bounds |= values.notna() & (values < lower)
        if upper is not None:
            out_of_bounds |= values.notna() & (values > upper)
        count = int(out_of_bounds.sum())
        if count:
            keep &= ~out_of_bounds
            decisions.append(f"{column}: removed {count} rows outside [{lower if lower is not None else '-inf'}, {upper if upper is not None else 'inf'}]")

    removed = int((~keep).sum())
    return df.loc[keep].copy(), removed, decisions


def suggest_derived_columns(df):
    """Find simple numeric columns that are nearly a constant multiple of another."""
    numeric = df.select_dtypes(include="number")
    suggestions = set()
    cols = list(numeric.columns)
    for i, first in enumerate(cols):
        for second in cols[i + 1:]:
            pair = numeric[[first, second]].dropna()
            if len(pair) < 3 or (pair[first] == 0).all():
                continue
            denominator = pair[first].where(pair[first] != 0)
            ratio = pair[second] / denominator
            ratio = ratio.dropna()
            if len(ratio) >= 3 and ratio.std() < 1e-8:
                suggestions.add(second)
    return sorted(suggestions)


async def cleaner(r: Reporter, params):
    method = params.get("method", "csv")
    original_name = params.get("original_name", "dataset.csv")

    await r.report("progress", progress="Loading the dataset...", agent=1)
    if method == "kaggle":
        split_result = splitUrlAndFile(original_name)
        if not split_result["success"]:
            await r.report("error", message=str(split_result["error"]), agent=1)
            return
        url, filename = split_result["data"]
        path_result = loadDataViaKaggle(url, filename)
        if not path_result["success"]:
            await r.report("error", message=str(path_result["error"]), agent=1)
            return
        dataset_path = path_result["data"]
    else:
        file_id = params.get("file_id")
        dataset_path = UPLOAD_DIR / f"{file_id}.csv" if file_id else original_name

    load_result = loadDataViaCSV(str(dataset_path))
    if not load_result["success"]:
        await r.report("error", message=str(load_result["error"]), agent=1)
        return

    df = load_result["data"]
    before_rows = len(df)
    df.columns = [str(col).strip().lower() for col in df.columns]
    # Keep duplicate headers distinct after normalizing them.
    names = list(df.columns)
    counts = {}
    unique_names = []
    for name in names:
        counts[name] = counts.get(name, 0) + 1
        unique_names.append(name if counts[name] == 1 else f"{name}_{counts[name]}")
    df.columns = unique_names
    await r.report("progress", progress=f"Loaded {len(df)} rows and {len(df.columns)} columns.", agent=1)
    original_columns = list(df.columns)
    conversions = []
    null_fills = []
    outlier_decisions = []
    await r.report("table", data=df_to_json(df.head()), agent=1)
    await r.report("table", data=df_to_json(pd.DataFrame(df_info(df))), agent=1)

    # Agent 1: IDs and duplicate rows.
    id_columns = [col for col in df.columns if len(df) > 0 and df[col].nunique(dropna=False) == len(df)]
    for col in id_columns:
        keep = await r.ask(1, f"'{col}' looks like an ID column. Remove it? (yes/no)", kind="confirmation")
        if str(keep).lower() == "yes":
            await drop_col(df, col, r, 1)
    duplicates = int(df.duplicated().sum())
    if duplicates:
        remove = await r.ask(1, f"Found {duplicates} duplicate rows. Remove them? (yes/no)", kind="confirmation")
        if str(remove).lower() == "yes":
            df.drop_duplicates(inplace=True)
            await r.report("progress", progress=f"Removed {duplicates} duplicate rows.", agent=1)

    if df.empty or not len(df.columns):
        await r.report("error", message="No rows or columns remain to clean.", agent=1)
        return

    # Agent 2: select each column's kind, type conversion, or removal.
    kind_options = ["Categorical", "Numerical", "Discrete", "Non-Categorical"]
    dtype_options = ["No Change", "String", "Int", "Float", "Boolean", "Datetime", "Delete"]
    rows = [str(col) for col in df.columns]
    kind_defaults = []
    for col in df.columns:
        series = df[col]
        unique_count = int(series.nunique(dropna=True))
        if pd.api.types.is_numeric_dtype(series.dtype) and not pd.api.types.is_bool_dtype(series.dtype):
            kind_defaults.append("Discrete" if unique_count < 10 else "Numerical")
        elif pd.api.types.is_string_dtype(series.dtype) or pd.api.types.is_object_dtype(series.dtype):
            kind_defaults.append("Categorical" if unique_count < 10 else "Non-Categorical")
        else:
            kind_defaults.append("Non-Categorical")
    choices = await r.ask(
        2,
        "Suggested data kinds are preselected from each column's type and number of unique values. Review or change them, then choose any datatype conversions.",
        kind="table_question",
        options=table_options(
            ["Column", "Kind Of Data", "Change DataType"],
            rows,
            [kind_options, dtype_options],
            [[kind, "No Change"] for kind in kind_defaults],
        ),
    )
    for col in list(df.columns):
        kind = answer_value(choices, col, "Kind Of Data")
        target = answer_value(choices, col, "Change DataType")
        if target == "Delete":
            await drop_col(df, col, r, 2)
            continue
        if kind == "Categorical":
            unique_values = [str(value) for value in df[col].dropna().unique()]
            selected_values = await r.ask(
                2,
                f"Select the accepted values for '{col}'. Other values will be matched to the closest selected value, or set to missing.",
                kind="question",
                options=unique_values,
                multivalue=True,
            )
            allowed = selected_values if isinstance(selected_values, list) else []
            if allowed:
                def correct_category(value):
                    if pd.isna(value):
                        return value
                    match = process.extractOne(str(value).strip(), allowed, score_cutoff=80)
                    return match[0] if match else None
                df[col] = df[col].map(correct_category)
            else:
                df[col] = df[col].map(lambda value: value.strip().lower() if isinstance(value, str) else value)
        if target and target != "No Change":
            factor = 1.0
            conversion_rules = []
            if target in {"Int", "Float"}:
                categorical_attributes = [
                    str(attribute)
                    for attribute in df.columns
                    if answer_value(choices, attribute, "Kind Of Data") in {"Categorical", "Discrete"}
                ]
                attribute_values = {
                    attribute: [str(value) for value in df[attribute].dropna().drop_duplicates()]
                    for attribute in categorical_attributes
                }
                unit_tokens = {get_unit_token(value) for value in df[col].dropna()}
                units = sorted(unit_tokens - {""})
                if "" in unit_tokens or not units:
                    units.append("")
                if len(units) > 1 and units[-1] == "":
                    units = sorted(units[:-1]) + [""]
                if not units:
                    units = [""]
                conversion_rules = await r.ask(
                    2,
                    f"Add conversion factors for '{col}'. A rule applies only when its attribute condition and extracted unit both match. Rules are checked top to bottom; unmatched rows use a factor of 1. Choose Skip below the table to use regular numeric parsing without extra rules.",
                    kind="table_question",
                    options={
                        "mode": "conversion_rules",
                        "columns": ["Attribute", "Operator", "Match Category", "Unit", "Conversion Factor"],
                        "rows": [],
                        "row_options": [],
                        "attributes": [str(attribute) for attribute in df.columns],
                        "operators": ["==", "!=", "<", ">", "<=", ">="],
                        "categorical_attributes": categorical_attributes,
                        "attribute_values": attribute_values,
                        "units": units,
                    },
                )
                if not isinstance(conversion_rules, list):
                    conversion_rules = []
            df[col] = convert_column(df[col], target, factor, conversion_rules, df)
            conversions.append(f"{col} -> {target}")
            await r.report("progress", progress=f"Converted '{col}' to {target}.", agent=2)

    # Agent 3: user-defined derived columns and explicit numeric bounds.
    derived_rules = await r.ask(
        3,
        "Create any derived columns you need. Each row defines one expression. You can use existing columns and derived columns from earlier rows.",
        kind="table_question",
        options={
            "mode": "derived_columns",
            "columns": ["Derived Column", "Column 1", "Operator", "Column 2 / Value"],
            "rows": [],
            "row_options": [],
            "attributes": [str(column) for column in df.columns],
            "operators": ["+", "-", "*", "/", "<", ">", "<=", ">=", "==", "!="],
        },
    )
    if isinstance(derived_rules, list) and derived_rules:
        try:
            apply_derived_columns(df, derived_rules)
            for rule in derived_rules:
                name = str(rule.get("name", "")).strip().lower()
                if name in df.columns:
                    await r.report("progress", progress=f"Created derived column '{name}'.", agent=3)
        except (TypeError, ValueError, KeyError) as error:
            await r.report("error", message=f"Could not create derived columns: {error}", agent=3)
            return

    numeric_columns = [str(column) for column in df.select_dtypes(include="number").columns]
    if numeric_columns:
        bounds_description = pd.DataFrame([
            {
                "Column": column,
                "Lower (current min)": pd.to_numeric(df[column], errors="coerce").min(),
                "Upper (current max)": pd.to_numeric(df[column], errors="coerce").max(),
                "Nulls": int(df[column].isna().sum()),
            }
            for column in numeric_columns
        ])
        await r.report("table", data=df_to_json(bounds_description), agent=3)
        bounds = await r.ask(
            3,
            "Set the allowed lower and upper values for each numeric column, including derived columns. Rows outside any entered bound will be removed. The starting values are the current minimum and maximum; edit them to trim the range, or leave a cell blank for no bound.",
            kind="table_question",
            options={
                "mode": "column_bounds",
                "columns": ["Column", "Lower Bound", "Upper Bound"],
                "rows": numeric_columns,
                "row_options": [],
                "bounds": [
                    {
                        "column": column,
                        "lower": "" if pd.isna(pd.to_numeric(df[column], errors="coerce").min()) else str(pd.to_numeric(df[column], errors="coerce").min()),
                        "upper": "" if pd.isna(pd.to_numeric(df[column], errors="coerce").max()) else str(pd.to_numeric(df[column], errors="coerce").max()),
                    }
                    for column in numeric_columns
                ],
            },
        )
        if isinstance(bounds, list):
            try:
                df, bounds_removed, bounds_decisions = apply_column_bounds(df, bounds)
                outlier_decisions.extend(bounds_decisions)
                await r.report("progress", progress=f"Removed {bounds_removed} rows outside the selected column bounds.", agent=3)
            except (TypeError, ValueError, KeyError) as error:
                await r.report("error", message=f"Could not apply column bounds: {error}", agent=3)
                return

    # Agent 4: correlations, IQR outliers, and user-selected column removals.
    numeric = df.select_dtypes(include="number")
    pairs = []
    for i, first in enumerate(numeric.columns):
        for second in numeric.columns[i + 1:]:
            corr = numeric[first].corr(numeric[second])
            if pd.notna(corr) and abs(corr) >= 0.90:
                pairs.append((first, second, round(float(corr), 3)))
    if pairs:
        await r.report("table", data=df_to_json(pd.DataFrame(pairs, columns=["Column 1", "Column 2", "Correlation"])), agent=4)
        for first, second, corr in pairs:
            if first not in df.columns or second not in df.columns:
                continue
            choice = await r.ask(4, f"'{first}' and '{second}' have correlation {corr}. Choose which column to remove, or keep both.", kind="table_question", options=table_options(["Pair", "Action"], ["correlated_columns"], [["Keep both", f"Drop {first}", f"Drop {second}"]]))
            action = answer_value(choice, "correlated_columns", "Action")
            if action == f"Drop {first}" and first in df.columns:
                await drop_col(df, first, r, 4)
            elif action == f"Drop {second}" and second in df.columns:
                await drop_col(df, second, r, 4)

    for col in list(df.select_dtypes(include="number").columns):
        values = df[col].dropna()
        if len(values) < 4:
            continue
        q1, q3 = values.quantile([0.25, 0.75])
        iqr = q3 - q1
        mask = ((df[col] < q1 - 1.5 * iqr) | (df[col] > q3 + 1.5 * iqr)).fillna(False)
        count = int(mask.sum())
        if count:
            remove = await r.ask(4, f"'{col}' has {count} IQR outlier rows. Remove those rows? (yes/no)", kind="confirmation")
            if str(remove).lower() == "yes":
                df = df.loc[~mask].copy()
                outlier_decisions.append(f"{col}: removed {count} rows")
                await r.report("progress", progress=f"Removed {count} rows with outliers in '{col}'.", agent=4)
            else:
                outlier_decisions.append(f"{col}: kept {count} outlier rows")

    # Offer removal of any remaining column explicitly.
    if len(df.columns):
        remove_columns = await r.ask(
            4,
            "Choose columns to remove, or keep each column.",
            kind="table_question",
            options=table_options(["Column", "Action"], [str(col) for col in df.columns], [["Keep", "Remove"] for _ in df.columns]),
        )
        for col in list(df.columns):
            if answer_value(remove_columns, col, "Action") == "Remove":
                await drop_col(df, col, r, 4)

    # Agent 5: group-based missing-value filling and report.
    missing_before_fill = [
        {
            "Column": str(column),
            "Missing Values Before Fill": int(df[column].isna().sum()),
            "Data Type": str(df[column].dtype),
        }
        for column in df.columns
        if df[column].isna().any()
    ]
    if missing_before_fill:
        await r.report(
            "progress",
            progress="Columns with missing values before filling are listed below.",
            agent=5,
        )
        await r.report("table", data=df_to_json(pd.DataFrame(missing_before_fill)), agent=5)

    for col in list(df.columns):
        missing = int(df[col].isna().sum())
        if not missing:
            continue
        available_groups = [str(other) for other in df.columns if other != col]
        grouped_by = []
        filled_total = 0
        skipped = False
        remaining = missing

        while remaining and available_groups:
            if grouped_by:
                prompt = (
                    f"'{col}' started with {missing} missing values. Grouping by '{grouped_by[-1]}' filled "
                    f"{filled_total}; {remaining} remain. Select another column to group by, or choose Skip."
                )
            else:
                prompt = f"'{col}' has {remaining} missing values. Choose a column to group by, or choose Skip."

            selection = await r.ask(
                5,
                prompt,
                kind="table_question",
                options=table_options(["Column", "Group By"], [str(col)], [["Skip"] + available_groups]),
            )
            group_col = answer_value(selection, col, "Group_By")
            if not group_col or group_col == "Skip":
                skipped = True
                break

            available_groups.remove(group_col)
            grouped_by.append(group_col)
            before_group = remaining
            group_key = df[group_col].astype("object")
            missing_group_key = object()
            group_key = group_key.where(group_key.notna(), missing_group_key)
            grouped_values = pd.DataFrame({"group_key": group_key, "target": df[col]}, index=df.index)
            if pd.api.types.is_numeric_dtype(df[col]):
                group_fill = grouped_values.groupby("group_key", sort=False)["target"].median()
                fill_values = group_key.map(group_fill)
                if pd.api.types.is_integer_dtype(df[col]):
                    fill_values = fill_values.round().astype("Int64")
            else:
                def group_mode(series):
                    values = series.dropna()
                    if values.empty:
                        return pd.NA
                    counts = values.value_counts(dropna=True, sort=True)
                    return counts.index[0] if not counts.empty else pd.NA
                group_fill = grouped_values.groupby("group_key", sort=False)["target"].agg(group_mode)
                fill_values = group_key.map(group_fill)
            df[col] = df[col].fillna(fill_values)
            remaining = int(df[col].isna().sum())
            filled_this_group = before_group - remaining
            filled_total += filled_this_group
            await r.report(
                "progress",
                progress=f"Grouping '{col}' by '{group_col}' filled {filled_this_group} of the {before_group} remaining nulls; {remaining} remain.",
                agent=5,
            )

        fallback_label = ""
        if remaining and not skipped:
            if pd.api.types.is_numeric_dtype(df[col]):
                fallback = await r.ask(
                    5,
                    f"No more grouping columns remain for '{col}'. Enter one numeric value to fill the {remaining} remaining nulls, or type Skip.",
                    kind="question",
                )
                if str(fallback).strip().lower() != "skip":
                    fallback_value = parse_number(fallback)
                    if fallback_value is not None:
                        if pd.api.types.is_integer_dtype(df[col]):
                            fallback_value = int(round(fallback_value))
                        df[col] = df[col].fillna(fallback_value)
            else:
                categories = list(dict.fromkeys(str(value) for value in df[col].dropna().unique()))
                if categories:
                    fallback = await r.ask(
                        5,
                        f"No more grouping columns remain for '{col}'. Choose an existing category to fill the {remaining} remaining nulls, or choose Skip.",
                        kind="table_question",
                        options=table_options(["Column", "Fill With"], [str(col)], [["Skip"] + categories]),
                    )
                    fallback_value = answer_value(fallback, col, "Fill With")
                    if fallback_value and fallback_value != "Skip":
                        if pd.api.types.is_bool_dtype(df[col]):
                            fallback_value = str(fallback_value).strip().lower() in TRUE_VALUES
                        elif pd.api.types.is_datetime64_any_dtype(df[col]):
                            fallback_value = pd.to_datetime(fallback_value, errors="coerce")
                        df[col] = df[col].fillna(fallback_value)
                else:
                    fallback_label = "; no existing category was available for fallback"

            newly_filled = remaining - int(df[col].isna().sum())
            filled_total += newly_filled
            remaining = int(df[col].isna().sum())
            if newly_filled:
                fallback_label = f"; fallback filled {newly_filled}"
            elif remaining:
                fallback_label = "; remaining values were skipped or had no valid fallback"

        groups_text = ", ".join(grouped_by) if grouped_by else "none"
        null_fills.append(f"{col} grouped by {groups_text}; {filled_total} filled, {remaining} remain{fallback_label}")
        await r.report("progress", progress=f"'{col}': filled {filled_total} of {missing} missing values; {remaining} remain.", agent=5)

    CLEANED_DIR.mkdir(parents=True, exist_ok=True)
    safe_id = re.sub(r"[^A-Za-z0-9_-]", "", str(params.get("file_id") or "dataset")) or "dataset"
    output_name = f"cleaned_{safe_id}.csv"
    output_path = CLEANED_DIR / output_name
    df.to_csv(output_path, index=False)
    await r.report("download", agent=5, filename=output_name, url=f"/api/downloads/{output_name}")
    await r.report("table", data=df_to_json(pd.DataFrame([
        ["Starting rows", before_rows],
        ["Final rows", len(df)],
        ["Rows removed", before_rows - len(df)],
        ["Final columns", len(df.columns)],
        ["Columns removed", ", ".join(col for col in original_columns if col not in df.columns) or "None"],
        ["Type conversions", "; ".join(conversions) or "None"],
        ["Outlier decisions", "; ".join(outlier_decisions) or "None"],
        ["Null fills", "; ".join(null_fills) or "None"],
        ["Null cells remaining", int(df.isna().sum().sum())],
        ["Output file", output_name],
    ], columns=["Report", "Result"])), agent=5)
    await r.report("progress", progress="Cleaning complete. Use the download link to save the cleaned CSV.", agent=5)
