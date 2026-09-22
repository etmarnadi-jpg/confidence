# Test fixture sources

Every photo used by the Phase 3 scan tests and prompt tuning. None shows a real private
person: the people in `physique-*`, `posture-*`, `outfit-4` and `outfit-5` are drawn from shapes by
`draw_figures.py` (Python + PIL, run it to rebuild them). The rest are public-domain / CC0 photos from
Wikimedia Commons (food, raw ingredients, clothes on shop or museum mannequins), resized to at
most 1024 px and re-saved as JPEG.

| File | Source (Wikimedia Commons file page) | Licence |
|---|---|---|
| `food-1.jpg` | [BLT sandwich and chips.jpg](https://commons.wikimedia.org/wiki/File:BLT_sandwich_and_chips.jpg) | CC0 |
| `food-2.jpg` | [Breakfast meal - MyPlate 20210810-FNS-UNC-0018.jpg](https://commons.wikimedia.org/wiki/File:Breakfast_meal_-_MyPlate_20210810-FNS-UNC-0018.jpg) | Public domain |
| `food-3.jpg` | [Brioche bun egg breakfast sandwich with salad.jpg](https://commons.wikimedia.org/wiki/File:Brioche_bun_egg_breakfast_sandwich_with_salad.jpg) | CC0 |
| `food-4.jpg` | [Citrus salad - London, UK.jpg](https://commons.wikimedia.org/wiki/File:Citrus_salad_-_London,_UK.jpg) | CC0 |
| `food-5.jpg` | [Two pizza slices.jpg](https://commons.wikimedia.org/wiki/File:Two_pizza_slices.jpg) | CC0 |
| `outfit-1.jpg` | [1968 three piece suit by F.L. Dunne & Co, New York and Boston, wool twill 01.jpg](https://commons.wikimedia.org/wiki/File:1968_three_piece_suit_by_F.L._Dunne_%26_Co,_New_York_and_Boston,_wool_twill_01.jpg) | CC0 |
| `outfit-2.jpg` | [Mannequin,Advertising and shop window,A clothing store in Nishapur 07.jpg](https://commons.wikimedia.org/wiki/File:Mannequin,Advertising_and_shop_window,A_clothing_store_in_Nishapur_07.jpg) | CC0 |
| `outfit-3.jpg` | [Mannequin with designer apparel for sale Madison Avenue NYC.jpg](https://commons.wikimedia.org/wiki/File:Mannequin_with_designer_apparel_for_sale_Madison_Avenue_NYC.jpg) | CC0 |
| `ingredients-1.jpg` | [1260Food ingredients of home cooking 01.jpg](https://commons.wikimedia.org/wiki/File:1260Food_ingredients_of_home_cooking_01.jpg) | CC0 |
| `ingredients-2.jpg` | [A pile of tomatoes, onions, avocados, garlic, ginger, lemons.jpg](https://commons.wikimedia.org/wiki/File:A_pile_of_tomatoes,_onions,_avocados,_garlic,_ginger,_lemons.jpg) | CC0 |
| `physique-1..5.jpg` | drawn by `draw_figures.py` (synthetic, no real person) | made for this repo |
| `posture-1..5.jpg` | drawn by `draw_figures.py` (synthetic, no real person) | made for this repo |
| `outfit-4.jpg` | drawn by `draw_figures.py` (synthetic, no real person) | made for this repo |
| `outfit-5.jpg` | drawn by `draw_figures.py` (synthetic, no real person) | made for this repo |

Uses: `food-*` food scan (and `food-1` as the wrong photo for the outfit scan), `outfit-*` outfit
scan, `physique-*` physique scan, `posture-*` posture scan, `ingredients-*` recipe photo.
