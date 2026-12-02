#!/usr/bin/env python3
"""Build the compact offline catalog from USDA FoodData Central SR Legacy JSON."""

import argparse
import json
import zipfile

SOURCE_RELEASE = "USDA FoodData Central SR Legacy, April 2018"
SOURCE_URL = "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip"
NUTRIENTS = {
    "203": ("protein_g", "g"),
    "204": ("fat_g", "g"),
    "205": ("carbohydrate_g", "g"),
    "208": ("energy_kcal", "kcal"),
    "291": ("fiber_g", "g"),
    "269": ("sugar_g", "g"),
    "307": ("sodium_mg", "mg"),
    "606": ("saturated_fat_g", "g"),
    "601": ("cholesterol_mg", "mg"),
    "301": ("calcium_mg", "mg"),
    "303": ("iron_mg", "mg"),
    "304": ("magnesium_mg", "mg"),
    "305": ("phosphorus_mg", "mg"),
    "306": ("potassium_mg", "mg"),
    "309": ("zinc_mg", "mg"),
    "401": ("vitamin_c_mg", "mg"),
    "262": ("caffeine_mg", "mg"),
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input_zip", help="USDA SR Legacy JSON ZIP download")
    parser.add_argument("output_json", help="Compact JSON output path")
    args = parser.parse_args()

    with zipfile.ZipFile(args.input_zip) as archive:
        source_name = next(name for name in archive.namelist() if name.endswith(".json"))
        source = json.load(archive.open(source_name))

    foods = []
    for food in source["SRLegacyFoods"]:
        values = {}
        for item in food.get("foodNutrients", []):
            nutrient = item.get("nutrient", {})
            number = str(nutrient.get("number", ""))
            if number in NUTRIENTS and item.get("amount") is not None:
                key, unit = NUTRIENTS[number]
                values[key] = {"amountPer100g": item["amount"], "unit": unit}
        if not all(key in values for key in ("energy_kcal", "protein_g", "carbohydrate_g", "fat_g")):
            continue
        foods.append({
            "id": f"usda-{food['fdcId']}",
            "sourceFoodId": str(food["fdcId"]),
            "name": food["description"],
            "nutrients": values,
        })

    with open(args.output_json, "w", encoding="utf-8") as target:
        json.dump({
            "source": SOURCE_RELEASE,
            "sourceUrl": SOURCE_URL,
            "license": "CC0 1.0",
            "foods": foods,
        }, target, ensure_ascii=False, separators=(",", ":"))
    print(f"Wrote {len(foods)} foods to {args.output_json}")


if __name__ == "__main__":
    main()
