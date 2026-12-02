# Offline Food Catalog

The bundled catalog is generated from USDA FoodData Central's SR Legacy April 2018 JSON download. It currently contains 7,793 foods with stable FDC IDs and available values for calories, protein, carbohydrate, fat, fiber, total sugar, and sodium per 100 g.

USDA FoodData Central data are published under CC0 1.0. The app identifies USDA FoodData Central as the source in the Food diary and records the source release in nutrient rows. See [USDA licensing and downloads](https://fdc.nal.usda.gov/download-datasets/).

To regenerate the compact asset after reviewing a new source release:

1. Download the SR Legacy JSON archive from FoodData Central.
2. Run `python3 scripts/prepare-food-catalog.py <archive.zip> src/data/usda-foods.json`.
3. Review the source release and nutrient IDs in the script, then update the catalog version in `lib/nutritionRepository.ts`.
4. Run typecheck and the nutrition/migration tests before shipping.

SR Legacy is a static catalog; custom foods are the offline path for missing or newer items. Food log snapshots keep prior diary values stable if a future catalog release changes a food record.
