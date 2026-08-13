from pathlib import Path
import pandas as pd
from faker import Faker

DATA_FILES = [
    "sleep_record.csv",
    "weight_log.csv",
    "daily_calories.csv",
    "daily_activities.csv",
    "daily_steps.csv",
]


def clean_csv(path: str | Path) -> pd.DataFrame:
    """Load and clean one fitness-tracker CSV file.

    Cleaning rules used in the coursework project:
    - remove rows without a user Id
    - remove rows without a date value when a date column is present
    - fill missing numeric values with the column mean
    """
    df = pd.read_csv(path)

    if "Id" in df.columns:
        df = df.dropna(subset=["Id"])

    date_columns = [c for c in df.columns if "date" in c.lower()]
    if date_columns:
        df = df.dropna(subset=[date_columns[0]])

    numeric_columns = df.select_dtypes(include="number").columns
    for column in numeric_columns:
        if column == "Id":
            continue
        if df[column].isna().any():
            df[column] = df[column].fillna(df[column].mean())

    return df


def load_and_clean_all(data_dir: str | Path = ".") -> dict[str, pd.DataFrame]:
    """Load all source CSV files that are available in data_dir."""
    data_dir = Path(data_dir)
    cleaned = {}

    for filename in DATA_FILES:
        path = data_dir / filename
        if path.exists():
            cleaned[filename] = clean_csv(path)

    return cleaned


def collect_unique_ids(dataframes: dict[str, pd.DataFrame]) -> list[int]:
    """Collect unique user IDs across all loaded dataframes."""
    ids = set()
    for df in dataframes.values():
        if "Id" in df.columns:
            ids.update(df["Id"].dropna().astype(int).unique())
    return sorted(ids)


def generate_users(ids: list[int], output_path: str | Path = "users.csv") -> pd.DataFrame:
    """Generate synthetic user metadata for the unique tracker IDs."""
    fake = Faker()
    Faker.seed(42)

    users = []
    for user_id in ids:
        first_name = fake.first_name()
        last_name = fake.last_name()
        age = fake.random_int(min=18, max=65)
        users.append(
            {
                "Id": user_id,
                "FirstName": first_name,
                "LastName": last_name,
                "Age": age,
            }
        )

    users_df = pd.DataFrame(users)
    users_df.to_csv(output_path, index=False)
    return users_df


def main() -> None:
    dataframes = load_and_clean_all()
    ids = collect_unique_ids(dataframes)

    if not ids:
        print("No source datasets found. Add the original CSV files and run again.")
        return

    users_df = generate_users(ids)
    print(f"Created users.csv with {len(users_df)} users.")


if __name__ == "__main__":
    main()
