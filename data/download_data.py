"""Download the real Kaggle dataset ("Credit Card Fraud Detection", ULB / Worldline) into data/.

    python data/download_data.py

Uses kagglehub. This public dataset downloads without a Kaggle login (about 66 MB zipped,
144 MB as creditcard.csv). If Kaggle ever asks for credentials, create an API token at
kaggle.com -> Settings -> API and follow the kagglehub instructions.
"""
import shutil
from pathlib import Path

import kagglehub

TARGET = Path(__file__).resolve().parent / "creditcard.csv"


def main() -> None:
    if TARGET.exists():
        print(f"{TARGET} already exists ({TARGET.stat().st_size / 1e6:.0f} MB). Nothing to do.")
        return
    src = Path(kagglehub.dataset_download("mlg-ulb/creditcardfraud")) / "creditcard.csv"
    shutil.copy(src, TARGET)
    print(f"Saved {TARGET} ({TARGET.stat().st_size / 1e6:.0f} MB)")


if __name__ == "__main__":
    main()
