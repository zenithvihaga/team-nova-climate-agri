# Ground Truth Labels - AI Vision Test Dataset (`data/test_images/`)

This dataset contains 11 open-license test images (8 crop disease samples + 3 regional soil samples) used for evaluating multimodal disease diagnosis and soil classification accuracy.

## 1. Crop Disease Images (`leaf_01.jpg` - `leaf_08.jpg`)

| Filename | Crop (`crop_id`) | Expected Disease (`disease_id`) | Pathogen / Scientific Name | Visual Symptoms | Source / License |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `leaf_01.jpg` | Paddy (`paddy`) | Rice Blast (`paddy_blast`) | *Magnaporthe oryzae* | Diamond/spindle-shaped gray-centered lesions with brown borders on rice leaves | [Wikimedia Commons / USDA-ARS (`Rice_blast_Magnaporthe_grisea.jpg`)](https://commons.wikimedia.org/wiki/File:Rice_blast_Magnaporthe_grisea.jpg) (Public Domain, 640x475) |
| `leaf_02.jpg` | Paddy (`paddy`) | Bacterial Leaf Blight (`paddy_bacterial_leaf_blight`) | *Xanthomonas oryzae* pv. *oryzae* | Yellow-to-white drying streaks along rice leaf margins and tips | Wikimedia Commons / Bugwood (CC) |
| `leaf_03.jpg` | Chilli (`chilli`) | Chilli Leaf Curl Virus (`chilli_leaf_curl`) | *Chilli leaf curl virus* (Begomovirus) | Upward curling, puckering, and stunting of young chilli/capsicum leaves | Wikimedia Commons (CC) |
| `leaf_04.jpg` | Chilli (`chilli`) | Chilli Anthracnose (`chilli_anthracnose`) | *Colletotrichum* spp. | Dark, sunken, water-soaked necrotic rot lesions on chilli fruit | Wikimedia Commons (CC) |
| `leaf_05.jpg` | Tomato (`tomato`) | Tomato Late Blight (`tomato_late_blight`) | *Phytophthora infestans* | Firm, dark brown/greasy lesions spreading across tomato fruit | Wikimedia Commons (CC) |
| `leaf_06.jpg` | Tomato (`tomato`) | Tomato Bacterial Wilt (`tomato_bacterial_wilt`) | *Ralstonia solanacearum* | Sudden green wilting and drooping of tomato leaves and shoots without yellowing | [Wikimedia Commons / USDA Forest Service #1234078](https://commons.wikimedia.org/wiki/File:Ralstonis_wilt_symptom.jpg) (Public Domain) |
| `leaf_07.jpg` | Potato (`potato`) | Potato Late Blight (`potato_late_blight`) | *Phytophthora infestans* | Large dark brown-to-black water-soaked necrotic patches on potato foliage | Wikimedia Commons (CC) |
| `leaf_08.jpg` | Carrot (`carrot`) | Carrot Leaf Blight (`carrot_leaf_blight`) | *Alternaria dauci* | Dark brown/black blighting and curling along carrot leaf margins | Wikimedia Commons / Bugwood (CC) |

## 2. Regional Soil Images (`soil_01.jpg` - `soil_03.jpg`)

| Filename | Reference Region / Zone | Expected Soil Type (`soil_type`) | Soil Characteristics | Suitable Crops | Source / License |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `soil_01.jpg` | Anuradhapura (Dry Zone) | Reddish Brown Earth (`reddish_brown_earth`) | Reddish-brown, well-drained granular mineral soil | Paddy, Chilli, Maize, Onion | Wikimedia Commons (CC) |
| `soil_02.jpg` | Kalutara (Low-Country Wet Zone) | Wet Clay / Alluvial Paddy Soil (`alluvial`) | High moisture retention, muddy/clayey texture | Lowland Paddy, Leafy Greens | Wikimedia Commons (CC) |
| `soil_03.jpg` | Nuwara Eliya (Upcountry Wet Zone) | Red-Yellow Podzolic / Humus-Rich Loam (`red_yellow_podzolic`) | Dark brown, crumbly, high organic matter upcountry soil | Potato, Carrot, Tomato, Cabbage | Wikimedia Commons (CC) |