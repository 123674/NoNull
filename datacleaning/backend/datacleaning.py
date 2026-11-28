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
    """Return alphabetic unit text, ignoring compact K/M/B scale suffixes."""
    if pd.isna(value):
        return ""
    text = str(value).strip()
    if re.search(r"(?<=\d)[kKmMbB]$", text):
        text = text[:-1]
    return re.sub(r"[^A-Za-z]", "", text).lower()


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


def table_options(columns, rows, row_options):
    return {"columns": columns, "rows": rows, "row_options": row_options}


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
    suffix_match = re.search(r"(?<=\d)([kKmMbB])$", text)
    suffix_factor = UNIT_FACTORS[suffix_match.group(1).lower()] if suffix_match else 1
    if suffix_match:
        text = text[:suffix_match.start()]
    unit = re.sub(r"[^A-Za-z]", "", text).lower()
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


def convert_column(series, target, factor=1.0):
    target = target.lower()
    if target in {"float", "int"}:
        converted = series.map(lambda value: parse_number(value, factor))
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
    kind_options = ["Categorical", "Numeric", "Discrete", "Non-Categorical"]
    dtype_options = ["No Change", "String", "Int", "Float", "Boolean", "Datetime", "Delete"]
    rows = [str(col) for col in df.columns]
    choices = await r.ask(
        2,
        "Choose the data kind, conversion, or removal action for each column.",
        kind="table_question",
        options=table_options(
            ["Column", "Kind Of Data", "Change DataType"],
            rows,
            [kind_options, dtype_options],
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
            if target in {"Int", "Float"}:
                units = sorted({get_unit_token(value) for value in df[col].dropna()} - {""})
                if units:
                    factor = {}
                for unit in units:
                    entered = await r.ask(
                        2,
                        f"Values in '{col}' use unit '{unit}'. Enter the factor to multiply values with this unit by (enter 1 to keep the same numeric scale).",
                        kind="question",
                    )
                    try:
                        factor[unit] = float(entered)
                    except (TypeError, ValueError):
                        factor[unit] = 1.0
            df[col] = convert_column(df[col], target, factor)
            conversions.append(f"{col} -> {target}")
            await r.report("progress", progress=f"Converted '{col}' to {target}.", agent=2)

    # Agent 3: correlation, derived columns, IQR outliers, and user-selected removals.
    numeric = df.select_dtypes(include="number")
    pairs = []
    for i, first in enumerate(numeric.columns):
        for second in numeric.columns[i + 1:]:
            corr = numeric[first].corr(numeric[second])
            if pd.notna(corr) and abs(corr) >= 0.90:
                pairs.append((first, second, round(float(corr), 3)))
    if pairs:
        await r.report("table", data=df_to_json(pd.DataFrame(pairs, columns=["Column 1", "Column 2", "Correlation"])), agent=3)
        for first, second, corr in pairs:
            if first not in df.columns or second not in df.columns:
                continue
            choice = await r.ask(3, f"'{first}' and '{second}' have correlation {corr}. Choose which column to remove, or keep both.", kind="table_question", options=table_options(["Pair", "Action"], ["correlated_columns"], [["Keep both", f"Drop {first}", f"Drop {second}"]]))
            action = answer_value(choice, "correlated_columns", "Action")
            if action == f"Drop {first}" and first in df.columns:
                await drop_col(df, first, r, 3)
            elif action == f"Drop {second}" and second in df.columns:
                await drop_col(df, second, r, 3)

    for col in suggest_derived_columns(df):
        if col not in df.columns:
            continue
        remove = await r.ask(3, f"'{col}' looks like a derived numeric column. Remove it? (yes/no)", kind="confirmation")
        if str(remove).lower() == "yes":
            await drop_col(df, col, r, 3)

    for col in list(df.select_dtypes(include="number").columns):
        values = df[col].dropna()
        if len(values) < 4:
            continue
        q1, q3 = values.quantile([0.25, 0.75])
        iqr = q3 - q1
        mask = ((df[col] < q1 - 1.5 * iqr) | (df[col] > q3 + 1.5 * iqr)).fillna(False)
        count = int(mask.sum())
        if count:
            remove = await r.ask(3, f"'{col}' has {count} IQR outlier rows. Remove those rows? (yes/no)", kind="confirmation")
            if str(remove).lower() == "yes":
                df = df.loc[~mask].copy()
                outlier_decisions.append(f"{col}: removed {count} rows")
                await r.report("progress", progress=f"Removed {count} rows with outliers in '{col}'.", agent=3)
            else:
                outlier_decisions.append(f"{col}: kept {count} outlier rows")

    # Offer removal of any remaining column explicitly.
    if len(df.columns):
        remove_columns = await r.ask(
            3,
            "Choose columns to remove, or keep each column.",
            kind="table_question",
            options=table_options(["Column", "Action"], [str(col) for col in df.columns], [["Keep", "Remove"] for _ in df.columns]),
        )
        for col in list(df.columns):
            if answer_value(remove_columns, col, "Action") == "Remove":
                await drop_col(df, col, r, 3)

    # Agent 4: group-based missing-value filling and report.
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
                4,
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
            if pd.api.types.is_numeric_dtype(df[col]):
                fill_values = df.groupby(group_col, dropna=False)[col].transform("median")
                if pd.api.types.is_integer_dtype(df[col]):
                    fill_values = fill_values.round().astype("Int64")
            else:
                def group_mode(series):
                    mode = series.mode(dropna=True)
                    return mode.iloc[0] if not mode.empty else pd.NA
                fill_values = df.groupby(group_col, dropna=False)[col].transform(group_mode)
            df[col] = df[col].fillna(fill_values)
            remaining = int(df[col].isna().sum())
            filled_this_group = before_group - remaining
            filled_total += filled_this_group
            await r.report(
                "progress",
                progress=f"Grouping '{col}' by '{group_col}' filled {filled_this_group} of the {before_group} remaining nulls; {remaining} remain.",
                agent=4,
            )

        fallback_label = ""
        if remaining and not skipped:
            if pd.api.types.is_numeric_dtype(df[col]):
                fallback = await r.ask(
                    4,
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
                        4,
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
        await r.report("progress", progress=f"'{col}': filled {filled_total} of {missing} missing values; {remaining} remain.", agent=4)

    CLEANED_DIR.mkdir(parents=True, exist_ok=True)
    safe_id = re.sub(r"[^A-Za-z0-9_-]", "", str(params.get("file_id") or "dataset")) or "dataset"
    output_name = f"cleaned_{safe_id}.csv"
    output_path = CLEANED_DIR / output_name
    df.to_csv(output_path, index=False)
    await r.report("download", agent=4, filename=output_name, url=f"/api/downloads/{output_name}")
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
    ], columns=["Report", "Result"])), agent=4)
    await r.report("progress", progress="Cleaning complete. Use the download link to save the cleaned CSV.", agent=4)
