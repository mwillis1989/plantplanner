/* West Coast Plant Project — BC Commercial Greenhouse Production Dataset
 * Structured reference data for greenhouse structures, glazing, framing,
 * benches, propagation containers, crop profiles, lighting, fertigation,
 * irrigation water temperature, and integrated pest management (IPM).
 */
(function () {
  window.WCPP_GREENHOUSE_DATA = {
    structures: [
      {
        id: 'venlo',
        name: 'Venlo / Gutter-Connected',
        defaultWidthM: 12.8,
        defaultLengthM: 40.0,
        gutterHeightM: 5.5,
        ridgeHeightM: 6.4,
        framingShadeLoss: 0.09,
        snowWindNote: 'Engineered steel truss and aluminum glazing bars; high snow/wind load rating when heated to melt wet coastal snow.',
        bcOrientationTip: 'Orient ridges N–S in BC Lower Mainland multi-span ranges so gutter shadows sweep evenly across the crop canopy.'
      },
      {
        id: 'quonset',
        name: 'Quonset / Hoop House',
        defaultWidthM: 9.1,
        defaultLengthM: 30.5,
        gutterHeightM: 1.8,
        ridgeHeightM: 4.2,
        framingShadeLoss: 0.14,
        snowWindNote: 'Curved steel bows shed wind well; flat crown can hold heavy wet BC snow unless interior purlins and heat are maintained.',
        bcOrientationTip: 'Run single-span Quonsets E–W above 49°N for maximum winter sun capture, or N–S for summer crop uniformity.'
      },
      {
        id: 'gothic-arch',
        name: 'Gothic Arch',
        defaultWidthM: 9.1,
        defaultLengthM: 30.5,
        gutterHeightM: 2.1,
        ridgeHeightM: 4.9,
        framingShadeLoss: 0.13,
        snowWindNote: 'Pointed arch sheds heavy wet coastal snow and condensation droplets far better than round Quonsets.',
        bcOrientationTip: 'E–W orientation maximizes low-angle winter solar gain in BC; steep sidewalls improve headroom for tall trellised crops.'
      },
      {
        id: 'a-frame',
        name: 'A-Frame / Gable',
        defaultWidthM: 7.3,
        defaultLengthM: 18.3,
        gutterHeightM: 2.4,
        ridgeHeightM: 4.5,
        framingShadeLoss: 0.15,
        snowWindNote: 'Straight rafters with 26°–32° roof pitch shed snow reliably and support rigid polycarbonate or glass panels.',
        bcOrientationTip: 'Orient ridge E–W for standalone BC winter houses to maximize south-facing roof transmission.'
      },
      {
        id: 'lean-to',
        name: 'Lean-To',
        defaultWidthM: 3.7,
        defaultLengthM: 9.1,
        gutterHeightM: 2.1,
        ridgeHeightM: 3.4,
        framingShadeLoss: 0.17,
        snowWindNote: 'Anchored to an existing building wall; watch for roof snow slide-off from the upper structure.',
        bcOrientationTip: 'Attach to a south- or southeast-facing wall in BC to capture winter sun and buffer cold northeast outflow winds.'
      },
      {
        id: 'sawtooth',
        name: 'Sawtooth',
        defaultWidthM: 12.0,
        defaultLengthM: 30.0,
        gutterHeightM: 4.0,
        ridgeHeightM: 5.8,
        framingShadeLoss: 0.14,
        snowWindNote: 'Vertical roof vents excel at passive buoyancy cooling; requires snow-load engineering along the vertical vent step.',
        bcOrientationTip: 'Face vertical roof vents away from prevailing winter storm winds (typically east/northeast) to prevent wind-driven rain ingress.'
      },
      {
        id: 'retractable-roof',
        name: 'Retractable Roof',
        defaultWidthM: 12.2,
        defaultLengthM: 36.6,
        gutterHeightM: 4.2,
        ridgeHeightM: 5.0,
        framingShadeLoss: 0.11,
        snowWindNote: 'Open roof during light snow or close and heat during storms; ideal for hardening nursery stock and bedding plants.',
        bcOrientationTip: 'Ideal for BC spring hardening—retract roof on mild sunny days to deliver full UV-B and wind-toughened compact growth.'
      }
    ],

    glazing: [
      {
        id: 'single-poly',
        name: 'Single Polyethylene',
        parLabel: '80–90%',
        par: '80–90%',
        parMid: 0.85,
        irRetention: 'Low (70–80% IR loss unless IR-film)',
        ir: '70–80%',
        uvTransmission: 'High (~80% unless UV-inhibited)',
        uv: '80%',
        uvaBumblebeeOk: true,
        lifespanYears: '1–3 yrs'
      },
      {
        id: 'double-poly',
        name: 'Double Air-Inflated Polyethylene',
        parLabel: '65–80%',
        par: '65–80%',
        parMid: 0.725,
        irRetention: 'Moderate–High (air gap cuts heat loss ~35–40%)',
        ir: 'Moderate–High',
        uvTransmission: 'Low (UV-stabilized 6-mil film)',
        uv: 'UV-inhibited',
        uvaBumblebeeOk: true,
        lifespanYears: '3–4 yrs'
      },
      {
        id: 'twinwall-pc-4mm',
        name: '4 mm Twin-Wall Polycarbonate',
        thicknessMm: 4,
        parLabel: '80–82%',
        par: '80–82%',
        parMid: 0.81,
        uValue: 3.9,
        irRetention: 'Moderate (R-1.43; U 3.9 W/m²·K; 0–3% IR loss)',
        ir: '0–3%',
        uvTransmission: 'Very Low (UV-blocking coating)',
        uv: 'Low (UV-coated)',
        uvaBumblebeeOk: false,
        lifespanYears: '8–10 yrs'
      },
      {
        id: 'twinwall-pc-6mm',
        name: '6 mm Twin-Wall Polycarbonate',
        thicknessMm: 6,
        parLabel: '79–81%',
        par: '79–81%',
        parMid: 0.80,
        uValue: 3.6,
        irRetention: 'Moderate–High (R-1.54; U 3.6 W/m²·K; 0–3% IR loss)',
        ir: '0–3%',
        uvTransmission: 'Very Low (UV-blocking coating)',
        uv: 'Low (UV-coated)',
        uvaBumblebeeOk: false,
        lifespanYears: '10–12 yrs'
      },
      {
        id: 'twinwall-pc-8mm',
        name: '8 mm Twin-Wall Polycarbonate',
        thicknessMm: 8,
        parLabel: '78–80%',
        par: '78–80%',
        parMid: 0.79,
        uValue: 3.3,
        irRetention: 'High (R-1.72; U 3.3 W/m²·K; 0–3% IR loss)',
        ir: '0–3%',
        uvTransmission: 'Very Low (UV-blocking coating)',
        uv: 'Low (UV-coated)',
        uvaBumblebeeOk: false,
        lifespanYears: '10–15 yrs'
      },
      {
        id: 'twinwall-pc-10mm',
        name: '10 mm Twin-Wall Polycarbonate',
        thicknessMm: 10,
        parLabel: '76–79%',
        par: '76–79%',
        parMid: 0.775,
        uValue: 3.0,
        irRetention: 'High (R-1.89; U 3.0 W/m²·K; 0–3% IR loss)',
        ir: '0–3%',
        uvTransmission: 'Very Low (UV-blocking coating)',
        uv: 'Low (UV-coated)',
        uvaBumblebeeOk: false,
        lifespanYears: '10–15 yrs'
      },
      {
        id: 'triplewall-pc-16mm',
        name: '16 mm Triple-Wall Polycarbonate',
        thicknessMm: 16,
        parLabel: '72–76%',
        par: '72–76%',
        parMid: 0.74,
        uValue: 2.3,
        irRetention: 'Very High (R-2.50; U 2.3 W/m²·K; 0–2% IR loss)',
        ir: '0–2%',
        uvTransmission: 'Very Low (UV-blocking coating)',
        uv: 'Low (UV-coated)',
        uvaBumblebeeOk: false,
        lifespanYears: '12–15+ yrs'
      },
      {
        id: 'corrugated-pc',
        name: 'Corrugated Polycarbonate (0.8 mm)',
        thicknessMm: 0.8,
        parLabel: '82–88%',
        par: '82–88%',
        parMid: 0.85,
        uValue: 5.4,
        irRetention: 'Low–Moderate (single-layer rigid sheet; U 5.4 W/m²·K)',
        ir: 'Low–Moderate',
        uvTransmission: 'Very Low (UV-blocking coating)',
        uv: 'Low (UV-coated)',
        uvaBumblebeeOk: false,
        lifespanYears: '10–15 yrs'
      },
      {
        id: 'glass-venlo',
        name: 'Glass (Venlo / Standard)',
        parLabel: '85–90%',
        par: '85–90%',
        parMid: 0.875,
        irRetention: 'High (R-0.96 single / R-2.1 double; 0–4% IR loss)',
        ir: '0–4% (traps heat)',
        uvTransmission: 'Partial UV-A, blocks UV-B',
        uv: 'Some UV-A, no UV-B',
        uvaBumblebeeOk: true,
        lifespanYears: '25–40+ yrs'
      },
      {
        id: 'double-acrylic',
        name: 'Double Acrylic',
        parLabel: '83–87%',
        par: '83–87%',
        parMid: 0.85,
        irRetention: 'High (0% IR transmission; excellent clarity)',
        ir: '0%',
        uvTransmission: 'Low–Moderate (resists yellowing)',
        uv: 'Low',
        uvaBumblebeeOk: true,
        lifespanYears: '15–20+ yrs'
      },
      {
        id: 'fiberglass',
        name: 'Fiberglass',
        parLabel: '78–84%',
        par: '78–84%',
        parMid: 0.81,
        irRetention: 'High (~1% IR transmission; strong light diffusion)',
        ir: '1%',
        uvTransmission: 'Low (~15%; yellows with age)',
        uv: '15%',
        uvaBumblebeeOk: false,
        lifespanYears: '10–15 yrs'
      }
    ],

    framingPresets: [
      {
        id: 'venlo-aluminum',
        name: 'Minimal Venlo Aluminum',
        purlinSpacingNote: 'Slender aluminum glazing bars on wide steel trusses (3.2–4.0 m bays); minimal overhead shadow.',
        shadeLoss: 0.09
      },
      {
        id: 'galvanized-steel',
        name: 'Standard Galvanized Steel Bows / Purlins',
        purlinSpacingNote: 'Tubular steel arches on 1.2–1.8 m centres with longitudinal purlins and wind bracing.',
        shadeLoss: 0.14
      },
      {
        id: 'heavy-wood',
        name: 'Heavy Wood Post-and-Purlin',
        purlinSpacingNote: 'Dimensional lumber rafters and purlins on 0.6–1.2 m centres; highest structural shade factor.',
        shadeLoss: 0.20
      }
    ],

    benches: [
      {
        id: 'rolling-ebb-flow',
        name: 'Rolling / Ebb-and-Flow (Flood)',
        efficiencyPct: 85,
        defaultWidthM: 1.8,
        defaultLengthM: 12.0,
        defaultAisleM: 0.55,
        notes: 'Single movable aisle maximizes space use (80–90%); closed-loop sub-irrigation keeps foliage dry and reduces Botrytis.'
      },
      {
        id: 'fixed-wire-mesh',
        name: 'Fixed Wire-Mesh / Expanded Metal',
        efficiencyPct: 68,
        defaultWidthM: 1.5,
        defaultLengthM: 10.0,
        defaultAisleM: 0.75,
        notes: 'Open mesh promotes under-bench airflow and drainage; durable workhorse for potted floriculture and retail.'
      },
      {
        id: 'peninsula',
        name: 'Peninsula',
        efficiencyPct: 75,
        defaultWidthM: 1.6,
        defaultLengthM: 6.0,
        defaultAisleM: 0.80,
        notes: 'Perpendicular benches off a central spine aisle; strong cart access and workflow balance for mid-size ranges.'
      },
      {
        id: 'propagation-mist',
        name: 'Propagation Mist Bench (Bottom Heat)',
        efficiencyPct: 72,
        defaultWidthM: 1.5,
        defaultLengthM: 8.0,
        defaultAisleM: 0.75,
        notes: 'Equipped with hydronic or electric root-zone heating (21–24 °C) and intermittent mist boom/nozzles for rooting cuttings and plugs.'
      },
      {
        id: 'high-wire-gutter',
        name: 'High-Wire Gutter / Floor-Grown',
        efficiencyPct: 90,
        defaultWidthM: 1.6,
        defaultLengthM: 35.0,
        defaultAisleM: 0.85,
        notes: 'Hanging steel gutters or white-poly floor slabs on 1.6 m centres with pipe-rail heating tracks for tomatoes, peppers, and cucumbers.'
      }
    ],

    containers: {
      trays: [
        {
          id: 'tray-1020',
          name: '1020 Standard Flat (Open / Insert)',
          widthCm: 27.9,
          lengthCm: 54.6,
          cells: 1,
          cellVolumeMl: 4500,
          propTempC: '20–24 °C',
          mistNote: 'Use humidity dome or light hand-mist until emergence; vent promptly to prevent damping-off.'
        },
        {
          id: 'tray-50',
          name: '50-Cell Propagation Tray',
          widthCm: 27.9,
          lengthCm: 54.6,
          cells: 50,
          cellVolumeMl: 85,
          propTempC: '21–24 °C',
          mistNote: 'Ideal for woody/herbaceous cuttings and large vegetable starts; 5–10 sec mist every 15–30 min in bright sun.'
        },
        {
          id: 'tray-72',
          name: '72-Cell Plug Tray',
          widthCm: 27.9,
          lengthCm: 54.6,
          cells: 72,
          cellVolumeMl: 55,
          propTempC: '21–24 °C',
          mistNote: 'Standard for greenhouse veg transplants and perennials; reduce mist frequency once callus and initial roots form.'
        },
        {
          id: 'tray-128',
          name: '128-Cell Plug Tray',
          widthCm: 27.9,
          lengthCm: 54.6,
          cells: 128,
          cellVolumeMl: 25,
          propTempC: '21–23 °C',
          mistNote: 'Balanced rooting volume for bedding annuals and herbs; feed light 50–75 ppm N once cotyledons expand.'
        },
        {
          id: 'tray-200',
          name: '200-Cell Plug Tray',
          widthCm: 27.9,
          lengthCm: 54.6,
          cells: 200,
          cellVolumeMl: 14,
          propTempC: '21–24 °C',
          mistNote: 'High-density annual/lettuce plugs; small media volume dries rapidly—use fine mist nozzles or boom irrigation.'
        },
        {
          id: 'tray-288',
          name: '288-Cell Plug Tray',
          widthCm: 27.9,
          lengthCm: 54.6,
          cells: 288,
          cellVolumeMl: 9,
          propTempC: '22–25 °C',
          mistNote: 'Commercial bedding-plant plug standard; requires germination chamber or fog/mist and strict EC (<0.75 mS/cm) early.'
        },
        {
          id: 'tray-512',
          name: '512-Cell Plug Tray',
          widthCm: 27.9,
          lengthCm: 54.6,
          cells: 512,
          cellVolumeMl: 4.5,
          propTempC: '22–25 °C',
          mistNote: 'Ultra-high-density seed plugs (petunia, begonia); requires automated boom misting and transplant within 4–5 weeks.'
        }
      ],
      pots: [
        {
          id: 'pot-4in',
          name: '4" (10 cm) Standard Pot',
          diameterOrWidthCm: 10.2,
          lengthCm: 10.2,
          potToPotSpacingCm: 10.2,
          finishSpacingCm: 15.0,
          mediaVolumeL: 0.45
        },
        {
          id: 'pot-6in',
          name: '6" (15 cm) Standard Pot',
          diameterOrWidthCm: 15.2,
          lengthCm: 15.2,
          potToPotSpacingCm: 15.2,
          finishSpacingCm: 35.0,
          mediaVolumeL: 1.5
        },
        {
          id: 'pot-8in',
          name: '8" (20 cm) Standard Pot',
          diameterOrWidthCm: 20.3,
          lengthCm: 20.3,
          potToPotSpacingCm: 20.3,
          finishSpacingCm: 45.0,
          mediaVolumeL: 3.8
        },
        {
          id: 'pot-10in-pan',
          name: '10" (25 cm) Pan / Hanging Basket',
          diameterOrWidthCm: 25.4,
          lengthCm: 25.4,
          potToPotSpacingCm: 25.4,
          finishSpacingCm: 55.0,
          mediaVolumeL: 5.5
        },
        {
          id: 'pot-1gal',
          name: '1-Gallon Nursery Pot',
          diameterOrWidthCm: 16.5,
          lengthCm: 16.5,
          potToPotSpacingCm: 16.5,
          finishSpacingCm: 30.0,
          mediaVolumeL: 3.0
        },
        {
          id: 'pot-2gal',
          name: '2-Gallon Nursery Pot',
          diameterOrWidthCm: 21.6,
          lengthCm: 21.6,
          potToPotSpacingCm: 21.6,
          finishSpacingCm: 40.0,
          mediaVolumeL: 6.2
        },
        {
          id: 'rockwool-slab',
          name: 'Rockwool Slab (100×15 cm)',
          diameterOrWidthCm: 15.0,
          lengthCm: 100.0,
          potToPotSpacingCm: 100.0,
          finishSpacingCm: 160.0,
          mediaVolumeL: 11.25
        },
        {
          id: 'coir-bag',
          name: 'Coco Coir Grow Bag (100×20 cm)',
          diameterOrWidthCm: 20.0,
          lengthCm: 100.0,
          potToPotSpacingCm: 100.0,
          finishSpacingCm: 160.0,
          mediaVolumeL: 24.0
        }
      ]
    },

    crops: [
      {
        id: 'tomatoes',
        name: 'Greenhouse Tomatoes',
        category: 'Vegetable',
        types: 'Beefsteak, TOV, Roma, Cocktail, Cherry, Grape, Heirloom',
        spacing: '2.5–3.2 stems/m² (start ~2.5 winter, twin-head to 3.2–3.5 spring/summer on 1.6 m gutter rows)',
        yieldSummary: '50 kg/m²/yr avg (Cherry 20–25, Cocktail 40–45, TOV 60, Beef 70 kg/m²)',
        yieldNumericKgM2: 50,
        yieldUnit: 'kg/m²/yr',
        targetDliMin: 20,
        targetDliMax: 30,
        ecTarget: '2.2–3.0 mS/cm (feed) | 3.0–4.5 mS/cm (drain)',
        phTarget: '5.5–5.8',
        tempDayC: '20–23 °C',
        tempNightC: '16–18 °C',
        temp24hC: '18–21 °C',
        difNote: 'Positive DIF (+3–4 °C) drives generative fruit set; pre-dawn drop helps balance vigorous vegetative heads.',
        co2TargetPpm: 900,
        co2MaxPpm: 3000,
        waterTempMinC: 14,
        waterTempOptimalC: '18–21 °C',
        pollinationNote: 'Bumblebees introduced weekly starting at first flower opening (Jan–Aug). UV-A transmitting glazing aids navigation.',
        pollination: 'Bumblebees introduced weekly starting at first flower opening (Jan–Aug). UV-A transmitting glazing aids navigation.',
        excludeBees: false,
        photoperiod: 'Day-neutral; responds strongly to high-intensity supplemental lighting (12–18 h/day in winter).',
        tempRange: '18–22 °C 24h avg (photosynthesis stops >35 °C)',
        co2Limit: '>3,000 ppm toxicity; target 800–1,200 ppm winter / 400 ppm summer',
        training: 'High-wire single stem (twisting clockwise or vine clips); twin-heading on every 2nd stem (Feb–Apr); biweekly stem lowering.',
        pruning: 'Deleaf ~3 lower leaves/week to maintain 15–20 active leaves/plant; prune extra flowers per truss; top growing point 10 weeks before final harvest.',
        nutritionNote: 'Start higher K early; shift to higher Ca during fruiting/harvest to prevent Blossom End Rot (Ca:K antagonism). Foliar Ca-chelate helps heirlooms.',
        pests: 'Whitefly, aphid, spider mite, cabbage looper',
        diseases: 'PepMV, ToBRFV, Botrytis, powdery mildew, Pythium, Fusarium',
        disorders: 'Blossom end rot, fruit cracking, uneven ripening, misshapen fruit'
      },
      {
        id: 'peppers',
        name: 'Greenhouse Peppers',
        category: 'Vegetable',
        types: 'Red, yellow, orange sweet bell; mini & hot peppers',
        spacing: '6.0–7.5 stems/m² (3 plants/slab × 2 stems, or 2 plants/slab × 3 stems on 1.6 m rows)',
        yieldSummary: '26–30 kg/m²/yr (Red/Yellow) | 22–26 kg/m²/yr (Orange)',
        yieldNumericKgM2: 28,
        yieldUnit: 'kg/m²/yr',
        targetDliMin: 18,
        targetDliMax: 28,
        ecTarget: '2.0–2.6 mS/cm (feed) | 2.8–3.8 mS/cm (drain)',
        phTarget: '5.5–5.8',
        tempDayC: '20–23 °C',
        tempNightC: '18–20 °C',
        temp24hC: '20–21.5 °C',
        difNote: 'Keep day/night swing modest (+2–3 °C); cool nights (<17 °C) cause parthenocarpic misshapen fruit.',
        co2TargetPpm: 800,
        co2MaxPpm: 2500,
        waterTempMinC: 15,
        waterTempOptimalC: '18–21 °C',
        pollinationNote: 'Self-fertile; bumblebees improve fruit shape and seed set. Dip hands in powdered milk solution (Jan–May) to inactivate PMMV.',
        pollination: 'Self-fertile; bumblebees improve fruit shape & seed set. Dip hands in powdered milk solution (Jan–May) to inactivate PMMV.',
        excludeBees: false,
        photoperiod: 'Day-neutral; caution with long HID photoperiods (fruit can become wrinkly).',
        tempRange: '20–23 °C day / 18–20 °C night (slowest crop: 8–10 wks set to ripe)',
        co2Limit: 'Target 800–1,000 ppm winter / 400 ppm summer',
        training: 'Allow main fork to split into 2 stems/plant (3 blocks/bag) or 3 stems/plant (2 blocks/bag). Twine twisting; no stem lowering required.',
        pruning: 'Prune laterals biweekly back to 1 leaf (Jan–Apr) then 2 leaves (Apr–Sep). Keep 1 fruit per 2 leaves on main stem; remove secondary side-shoot flowers.',
        nutritionNote: 'Watch Ca:K balance closely to prevent Blossom End Rot; steady irrigation prevents sunscald and cracking.',
        pests: 'Thrips, lygus bug, spider mite, aphid, pepper vine weevil, BMSB',
        diseases: 'PMMV (Pepper Mild Mottle Virus), Fusarium, Pythium, Botrytis, powdery mildew',
        disorders: 'Blossom end rot, sunscald, cracking, misshapen fruit'
      },
      {
        id: 'cucumbers',
        name: 'Greenhouse Cucumbers',
        category: 'Vegetable',
        types: 'Long English (European) & Mini cucumbers',
        spacing: '1.3–1.8 plants/m² (Umbrella) | 2.5–3.5 stems/m² (High-Wire)',
        yieldSummary: '~150 fruit/m²/yr (Long English) | ~300 fruit/m²/yr (Mini)',
        yieldNumericKgM2: 150,
        yieldUnit: 'fruit/m²/yr',
        targetDliMin: 20,
        targetDliMax: 30,
        ecTarget: '1.8–2.4 mS/cm (feed) | 2.2–3.0 mS/cm (drain)',
        phTarget: '5.5–5.8',
        tempDayC: '21–24 °C',
        tempNightC: '19–21 °C',
        temp24hC: '20–22.5 °C',
        difNote: 'Warm, steady 24h mean drives rapid node production; avoid abrupt cold drops that trigger condensation and gummy stem blight.',
        co2TargetPpm: 850,
        co2MaxPpm: 2500,
        waterTempMinC: 16,
        waterTempOptimalC: '19–21 °C',
        pollinationNote: 'Parthenocarpic (seedless) — strictly exclude bees with vent screening to prevent swollen, seeded, misshapen fruit.',
        pollination: 'Parthenocarpic (seedless) — exclude bees to prevent misshapen seeded fruit.',
        excludeBees: true,
        photoperiod: 'Day-neutral; tolerates up to ~24 h supplemental lighting.',
        tempRange: '21–24 °C day / 19–21 °C night (fast-growing, high transpiration)',
        co2Limit: '>2,500 ppm toxicity; target 800–1,000 ppm winter',
        training: 'High-Wire (single stem, all laterals removed weekly, stem lowered — best light & yield) or Umbrella (top at wire ~11 nodes, 2 laterals draped down to ~1 m).',
        pruning: 'Crop 1: keep 4 fruits until wire; Crop 2–3: keep 8; thereafter 1 fruit per node. Deleaf ~1 old lower leaf/week. Run 2–3 crops/yr (reaches wire in 3 wks).',
        nutritionNote: 'Avoid overwatering and night irrigation — excess root pressure causes stem/fruit cracking and disease.',
        pests: 'Thrips, lygus bug, spider mite, whitefly, aphid, cabbage looper',
        diseases: 'Gummy stem blight, CGMMV, CVYV, powdery mildew, Pythium, Fusarium, Botrytis',
        disorders: 'Fruit cracking, soft neck, curved/short fruit, pale colour'
      },
      {
        id: 'poinsettia',
        name: 'Potted Poinsettia',
        category: 'Floriculture',
        types: '15 cm (6") standard, novelty bi-color/marble, topiary, Mumsettia/Kalsettia',
        spacing: 'Pot-to-pot (15 cm) at transplant → 35×35 cm (~8 pots/m²) at finish',
        yieldSummary: '16-week crop cycle (Aug–Nov) from rooted cuttings',
        yieldNumericKgM2: 0,
        yieldUnit: 'pots/bench',
        targetDliMin: 10,
        targetDliMax: 16,
        ecTarget: '1.5–2.2 mS/cm (feed) | 2.0–3.0 mS/cm (pour-through)',
        phTarget: '5.6–6.2',
        tempDayC: '20–22 °C',
        tempNightC: '17–19 °C',
        temp24hC: '18–21 °C',
        difNote: 'Use zero or negative DIF (−2 °C) or 2 h pre-dawn DIP to control internode stretch without heavy PGRs.',
        co2TargetPpm: 700,
        co2MaxPpm: 1500,
        waterTempMinC: 14,
        waterTempOptimalC: '18–20 °C',
        pollinationNote: 'Not required (ornamental bracts); exclude bees to avoid premature cyathia drop.',
        pollination: 'Not required (ornamental bracts).',
        excludeBees: false,
        photoperiod: 'Short-Day (<12 h light for flower initiation). Natural in BC by Week 38; use blackout curtains to block stray light.',
        tempRange: '18–22 °C (warm-grown; cold-sensitive in shipping)',
        co2Limit: 'Target 600–800 ppm during vegetative growth',
        training: 'Pinch shoot tip to encourage branching; track height weekly against graphical tracking curve.',
        pruning: 'Height control via negative DIF / pre-dawn DIP (2 h before & after dawn), spacing, or PGRs.',
        nutritionNote: 'Commercial 200 L Tank A/B liquid feed (see Fertigation Presets); include Mo and Ca to prevent bract edge burn; keep RH <85% to prevent leaf-margin "crud".',
        pests: 'Whitefly (both species), thrips, fungus gnats',
        diseases: 'Botrytis, Pythium root rot',
        disorders: 'Crud (high RH), bract edge burn (Ca), leaf scorching / low pH'
      },
      {
        id: 'chrysanthemum',
        name: 'Potted Chrysanthemum',
        category: 'Floriculture',
        types: 'Pot mums (5 cuttings/15 cm pot at 45° angle, or 8 in 10" pan), cut mums',
        spacing: 'Pot-to-pot (15 cm) for 2 wks → 30×30 cm (~11 pots/m²) finish',
        yieldSummary: '10–12 week cycle (2–3 wks Long Day → 8–9 wks Short Day)',
        yieldNumericKgM2: 0,
        yieldUnit: 'pots/bench',
        targetDliMin: 12,
        targetDliMax: 20,
        ecTarget: '1.8–2.5 mS/cm (feed; taper final 2–3 wks)',
        phTarget: '5.5–6.0',
        tempDayC: '19–21 °C',
        tempNightC: '17–19 °C',
        temp24hC: '18–20 °C',
        difNote: 'Negative DIF or morning DIP keeps pot mums compact; avoid >24 °C nights during short days (heat delay).',
        co2TargetPpm: 800,
        co2MaxPpm: 1200,
        waterTempMinC: 12,
        waterTempOptimalC: '18–20 °C',
        pollinationNote: 'Not required.',
        pollination: 'Not required.',
        excludeBees: false,
        photoperiod: '2–3 wks Long Days (>12 h) for vegetative growth, then 8–9 wks Short Days (<12 h blackout) for flowering.',
        tempRange: '18–21 °C (moderate-warm)',
        co2Limit: '>1,200 ppm toxicity (keep ≤1,000 ppm)',
        training: 'Space and pinch 2 weeks after planting; disbud 4 weeks after short-day start for uniform blooms.',
        pruning: 'Pinch shoot tips for branching; disbud selected flower buds; height control via DIF/DIP or PGRs.',
        nutritionNote: 'High light, high water (drip), high constant-feed liquid fertilizer; reduce fertilizer rate during final 2–3 weeks.',
        pests: 'Aphids, spider mites, thrips, whitefly, cabbage looper, leafminer',
        diseases: 'Powdery mildew, Botrytis',
        disorders: 'Uneven bud set (light leak during blackout), stem stretch'
      },
      {
        id: 'bedding-cut',
        name: 'Bedding & Cut Flowers',
        category: 'Floriculture',
        types: 'Cool: Freesia, Alstroemeria, Iris, Tulip, Cyclamen | Warm: Gerbera, Rose, Dahlia, Sunflower',
        spacing: 'Plugs: 128–512 cells/flat | 10 cm pots: 45–65/m² | Cut flowers: 6–12 plants/m²',
        yieldSummary: 'Cut flowers measured in stems/m²/yr; Bedding in Spring & Fall plug/liner cycles',
        yieldNumericKgM2: 0,
        yieldUnit: 'stems/m²/yr',
        targetDliMin: 12,
        targetDliMax: 22,
        ecTarget: '1.0–1.8 mS/cm (bedding) | 1.6–2.2 mS/cm (cut flowers)',
        phTarget: '5.4–6.0',
        tempDayC: '14–18 °C (cool) | 20–24 °C (warm)',
        tempNightC: '10–14 °C (cool) | 16–19 °C (warm)',
        temp24hC: '12–16 °C (cool) | 18–22 °C (warm)',
        difNote: 'Negative DIF / pre-dawn DIP plus UV-B hardening produces compact, ship-ready bedding plants.',
        co2TargetPpm: 800,
        co2MaxPpm: 1200,
        waterTempMinC: 12,
        waterTempOptimalC: '18–21 °C',
        pollinationNote: 'Not required.',
        pollination: 'Not required.',
        excludeBees: false,
        photoperiod: 'Long-Day (>12 h): Sunflower, Dahlia | Day-Neutral: Roses, Gerbera | Response time: 6–12 weeks.',
        tempRange: 'Cool crops: 12–16 °C | Warm crops: 18–24 °C',
        co2Limit: '>1,200 ppm toxicity for Gerbera; 800–1,000 ppm benefits Roses & Gerbera',
        training: 'Drip (Gerbera), perimeter/soaker hoses (3 lines/m bed width for cut flowers), or boom/overhead for high-density plugs.',
        pruning: 'Pinching, negative DIF / pre-dawn DIP, and UV-B hardening produce compact, sturdy bedding plants.',
        nutritionNote: 'Soilless pH 5.0–6.0; avoid high EC in propagation (<0.5 ppm B in source water); water temp >12 °C for cuttings.',
        pests: 'Thrips, aphids, spider mites, whitefly, fungus gnats',
        diseases: 'Botrytis, powdery mildew, Pythium',
        disorders: 'Oedema (>90% RH), leaf distortion (Roses), stretching (low R/FR)'
      }
    ],

    lighting: [
      {
        id: 'led-hort',
        name: 'Horticultural LED',
        defaultWatts: 650,
        watts: '400–800 W',
        efficacyUmolJ: 2.8,
        efficiency: '2.5–3.2 µmol/J (highest; minimal radiant heat)',
        lifespan: '35,000–50,000+ h',
        rFrRatio: 'Custom (typically 4.0–8.0+; optional far-red channel)',
        heatFraction: '~35–45% (mostly convective, low leaf radiant load)',
        bestUse: 'Top + inter-canopy lighting (tomatoes, cucumbers, floriculture); dimmable and spectrum-tunable.',
        use: 'Top + inter-canopy lighting (tomatoes, cucumbers, floriculture); custom R/B spectrum & dimming sync.'
      },
      {
        id: 'hps-hid',
        name: 'HPS (HID)',
        defaultWatts: 1000,
        watts: '400 / 1000 W',
        efficacyUmolJ: 1.7,
        efficiency: '1.5–1.9 µmol/J (~25% PAR)',
        lifespan: '15,000–24,000 h',
        rFrRatio: '2.5–3.5',
        heatFraction: '~75% (high radiant heat warms canopy in winter)',
        bestUse: 'Classic winter photosynthetic and photoperiod workhorse (12–20 h/day); pairs well with LEDs in hybrid ranges.',
        use: 'Classic photosynthetic & photoperiod workhorse (12–20 h/day); 75% energy emitted as heat.'
      },
      {
        id: 'mh-hid',
        name: 'Metal Halide (HID)',
        defaultWatts: 400,
        watts: '400 / 1000 W',
        efficacyUmolJ: 1.2,
        efficiency: '1.1–1.4 µmol/J (~20% PAR)',
        lifespan: '10,000–15,000 h',
        rFrRatio: '1.8–2.5',
        heatFraction: '~80%',
        bestUse: 'Broad white spectrum for compact vegetative growth and display houses; largely superseded by LEDs.',
        use: 'Balanced white light (natural foliage look); indoor landscapes, less common in commercial GH.'
      },
      {
        id: 'fluorescent-cw',
        name: 'Fluorescent (Cool White)',
        defaultWatts: 40,
        watts: '32 / 40 W',
        efficacyUmolJ: 0.9,
        efficiency: '0.8–1.0 µmol/J (~20% PAR)',
        lifespan: '8,000–20,000 h',
        rFrRatio: '2.0–4.0 (compact growth)',
        heatFraction: '~75–80% (low radiant heat at close range)',
        bestUse: 'Multi-tier germination rooms, tissue culture racks, and low-intensity photoperiod control.',
        use: 'High R/FR (2.0–4.0); ideal for germination rooms & low-intensity photoperiod.'
      },
      {
        id: 'incandescent',
        name: 'Incandescent',
        defaultWatts: 100,
        watts: '100 W',
        efficacyUmolJ: 0.3,
        efficiency: '~0.3 µmol/J (~7% PAR)',
        lifespan: '750–1,000 h',
        rFrRatio: '0.7 (low R/FR — promotes stem stretch)',
        heatFraction: '~93%',
        bestUse: 'Legacy night-break photoperiod interruption only (15–20 min at midnight); replace with flowering LEDs.',
        use: 'Low R/FR (0.7 — stretches stems); night-break photoperiod only (15–20 min at midnight).'
      },
      {
        id: 'custom',
        name: 'Custom Fixture',
        defaultWatts: null,
        watts: 'User-defined',
        efficacyUmolJ: null,
        efficiency: 'Custom µmol/J',
        lifespan: 'Varies',
        rFrRatio: 'Custom',
        heatFraction: 'Varies',
        bestUse: 'Custom fixture specs: set your own wattage, count, efficacy (µmol/J), and dimming below to match any grow light.',
        use: 'User-defined wattage, count, and efficacy (µmol/J).'
      }
    ],

    fertigationPresets: [
      {
        id: 'floriculture-200l',
        name: 'Commercial Floriculture (200 L A+B Stock)',
        cropIds: ['poinsettia', 'chrysanthemum', 'bedding-cut'],
        baseTankL: 200,
        defaultInjectorRatio: 100,
        targetEc: '1.6–2.0 mS/cm',
        targetPh: '5.6–6.0',
        notes: 'Balanced two-tank liquid feed for potted poinsettias, mums, and bedding plants. Keep Calcium Nitrate and Iron Chelate in Tank A separate from Phosphates and Sulphates in Tank B.',
        tankA: [
          { name: 'Calcium Nitrate (CaNO₃ — Solid)', amountG: 7800, unit: 'g' },
          { name: 'Potassium Nitrate (KNO₃)', amountG: 3500, unit: 'g' },
          { name: 'Iron Chelate (Fe 11% DTPA)', amountG: 430, unit: 'g' }
        ],
        tankB: [
          { name: 'Potassium Sulphate (K₂SO₄)', amountG: 360, unit: 'g' },
          { name: 'Mono Potassium Phosphate (MKP)', amountG: 1200, unit: 'g' },
          { name: 'Ammonium Nitrate (NH₄NO₃)', amountG: 650, unit: 'g' },
          { name: 'Magnesium Sulphate (Epsom Salt)', amountG: 3900, unit: 'g' }
        ],
        acidOptions: [
          { name: 'Nitric Acid (67%)', note: 'Credits NO₃⁻-N; common in low-alkalinity BC coastal water.' },
          { name: 'Phosphoric Acid (75%)', note: 'Credits P; reduce MKP in Tank B accordingly.' },
          { name: 'Sulfuric Acid (93%)', note: 'Credits SO₄²⁻-S; low cost for high-alkalinity well water.' }
        ],
        traces: [
          { name: 'Manganese Sulphate (MnSO₄)', amountG: 73, unit: 'g' },
          { name: 'Zinc Sulphate (ZnSO₄)', amountG: 11, unit: 'g' },
          { name: 'Boron (Solubor)', amountG: 20, unit: 'g' },
          { name: 'Copper Sulphate (CuSO₄)', amountG: 10, unit: 'g' },
          { name: 'Sodium Molybdate (Liquid)', amountMl: 7, unit: 'mL' }
        ]
      },
      {
        id: 'tomato-veg-gen',
        name: 'Greenhouse Tomato (Vegetative / Generative A+B)',
        cropIds: ['tomatoes'],
        baseTankL: 200,
        defaultInjectorRatio: 100,
        targetEc: '2.4–2.8 mS/cm',
        targetPh: '5.5–5.8',
        notes: 'High-K/Ca fruiting formulation for rockwool or coco coir tomatoes. Shift K:Ca ratio higher in early establishment and boost Ca during heavy truss load to prevent Blossom End Rot.',
        tankA: [
          { name: 'Calcium Nitrate (CaNO₃ — Greenhouse Grade)', amountG: 12000, unit: 'g' },
          { name: 'Potassium Nitrate (KNO₃)', amountG: 4500, unit: 'g' },
          { name: 'Iron Chelate (Fe 11% DTPA)', amountG: 350, unit: 'g' }
        ],
        tankB: [
          { name: 'Potassium Nitrate (KNO₃)', amountG: 3000, unit: 'g' },
          { name: 'Mono Potassium Phosphate (MKP)', amountG: 2600, unit: 'g' },
          { name: 'Potassium Sulphate (K₂SO₄)', amountG: 2800, unit: 'g' },
          { name: 'Magnesium Sulphate (Epsom Salt)', amountG: 5200, unit: 'g' }
        ],
        acidOptions: [
          { name: 'Nitric Acid (67%)', note: 'Preferred for pH control in tomato drip lines.' },
          { name: 'Phosphoric Acid (75%)', note: 'Use sparingly; offset MKP to avoid excess P.' }
        ],
        traces: [
          { name: 'Manganese Sulphate (MnSO₄)', amountG: 65, unit: 'g' },
          { name: 'Zinc Sulphate (ZnSO₄)', amountG: 25, unit: 'g' },
          { name: 'Boron (Solubor)', amountG: 35, unit: 'g' },
          { name: 'Copper Sulphate (CuSO₄)', amountG: 8, unit: 'g' },
          { name: 'Sodium Molybdate', amountG: 3, unit: 'g' }
        ]
      },
      {
        id: 'pepper-standard',
        name: 'Greenhouse Pepper (Fruiting A+B)',
        cropIds: ['peppers'],
        baseTankL: 200,
        defaultInjectorRatio: 100,
        targetEc: '2.1–2.5 mS/cm',
        targetPh: '5.5–5.8',
        notes: 'Balanced Ca and K with lower EC than tomato to avoid Blossom End Rot and fruit cracking. Maintain steady 30–40% overdrain on sunny days.',
        tankA: [
          { name: 'Calcium Nitrate (CaNO₃ — Greenhouse Grade)', amountG: 10500, unit: 'g' },
          { name: 'Potassium Nitrate (KNO₃)', amountG: 3200, unit: 'g' },
          { name: 'Iron Chelate (Fe 11% DTPA)', amountG: 300, unit: 'g' }
        ],
        tankB: [
          { name: 'Potassium Nitrate (KNO₃)', amountG: 2600, unit: 'g' },
          { name: 'Mono Potassium Phosphate (MKP)', amountG: 2200, unit: 'g' },
          { name: 'Potassium Sulphate (K₂SO₄)', amountG: 1400, unit: 'g' },
          { name: 'Magnesium Sulphate (Epsom Salt)', amountG: 4200, unit: 'g' }
        ],
        acidOptions: [
          { name: 'Nitric Acid (67%)', note: 'Standard acidifier for sweet pepper fertigation.' },
          { name: 'Sulfuric Acid (93%)', note: 'Useful when reducing excess N during dark winter weeks.' }
        ],
        traces: [
          { name: 'Manganese Sulphate (MnSO₄)', amountG: 60, unit: 'g' },
          { name: 'Zinc Sulphate (ZnSO₄)', amountG: 20, unit: 'g' },
          { name: 'Boron (Solubor)', amountG: 30, unit: 'g' },
          { name: 'Copper Sulphate (CuSO₄)', amountG: 8, unit: 'g' },
          { name: 'Sodium Molybdate', amountG: 3, unit: 'g' }
        ]
      },
      {
        id: 'cucumber-standard',
        name: 'Greenhouse Cucumber (High-Transpiration A+B)',
        cropIds: ['cucumbers'],
        baseTankL: 200,
        defaultInjectorRatio: 100,
        targetEc: '1.9–2.3 mS/cm',
        targetPh: '5.5–5.8',
        notes: 'Lower EC, high-nitrate and calcium feed for fast-growing Long English and Mini cucumbers. Stop irrigation 2–3 h before sunset to prevent root-pressure cracking.',
        tankA: [
          { name: 'Calcium Nitrate (CaNO₃ — Greenhouse Grade)', amountG: 10000, unit: 'g' },
          { name: 'Potassium Nitrate (KNO₃)', amountG: 3800, unit: 'g' },
          { name: 'Iron Chelate (Fe 11% DTPA)', amountG: 280, unit: 'g' }
        ],
        tankB: [
          { name: 'Potassium Nitrate (KNO₃)', amountG: 2400, unit: 'g' },
          { name: 'Mono Potassium Phosphate (MKP)', amountG: 2000, unit: 'g' },
          { name: 'Potassium Sulphate (K₂SO₄)', amountG: 1000, unit: 'g' },
          { name: 'Magnesium Sulphate (Epsom Salt)', amountG: 3800, unit: 'g' }
        ],
        acidOptions: [
          { name: 'Nitric Acid (67%)', note: 'Keeps pH 5.5–5.8 and supplies fast-uptake nitrate.' },
          { name: 'Phosphoric Acid (75%)', note: 'Alternative if N is already high; reduce MKP.' }
        ],
        traces: [
          { name: 'Manganese Sulphate (MnSO₄)', amountG: 55, unit: 'g' },
          { name: 'Zinc Sulphate (ZnSO₄)', amountG: 18, unit: 'g' },
          { name: 'Boron (Solubor)', amountG: 28, unit: 'g' },
          { name: 'Copper Sulphate (CuSO₄)', amountG: 7, unit: 'g' },
          { name: 'Sodium Molybdate', amountG: 3, unit: 'g' }
        ]
      },
      {
        id: 'leafy-greens-200l',
        name: 'Hydroponic Leafy Greens & Lettuce (NFT / DWC A+B)',
        cropIds: ['lettuce', 'leafy-greens', 'spinach', 'microgreens', 'hydroponic-lettuce'],
        baseTankL: 200,
        defaultInjectorRatio: 100,
        targetEc: '1.2–1.6 mS/cm',
        targetPh: '5.6–6.0',
        notes: 'Balanced Ca:K ratio to prevent tipburn on fast-growing butterhead and romaine lettuce in NFT channels or deep-water rafts.',
        tankA: [
          { name: 'Calcium Nitrate (CaNO₃ — Solid)', amountG: 6200, unit: 'g' },
          { name: 'Potassium Nitrate (KNO₃)', amountG: 2400, unit: 'g' },
          { name: 'Iron Chelate (Fe 11% DTPA)', amountG: 260, unit: 'g' }
        ],
        tankB: [
          { name: 'Potassium Nitrate (KNO₃)', amountG: 2200, unit: 'g' },
          { name: 'Mono Potassium Phosphate (MKP)', amountG: 1400, unit: 'g' },
          { name: 'Magnesium Sulphate (Epsom Salt)', amountG: 2800, unit: 'g' }
        ],
        acidOptions: [
          { name: 'Nitric Acid (67%)', note: 'Maintains pH 5.6–5.9 in recirculating NFT/DWC sumps.' },
          { name: 'Phosphoric Acid (75%)', note: 'Use when nitrate accumulation is a concern in winter.' }
        ],
        traces: [
          { name: 'Manganese Sulphate (MnSO₄)', amountG: 42, unit: 'g' },
          { name: 'Zinc Sulphate (ZnSO₄)', amountG: 14, unit: 'g' },
          { name: 'Boron (Solubor)', amountG: 22, unit: 'g' },
          { name: 'Copper Sulphate (CuSO₄)', amountG: 6, unit: 'g' },
          { name: 'Sodium Molybdate', amountG: 2.5, unit: 'g' }
        ]
      },
      {
        id: 'herbs-basil-200l',
        name: 'Culinary Herbs & Basil (Balanced A+B)',
        cropIds: ['basil', 'herbs', 'cilantro', 'mint', 'parsley', 'rosemary'],
        baseTankL: 200,
        defaultInjectorRatio: 100,
        targetEc: '1.4–1.8 mS/cm',
        targetPh: '5.6–6.0',
        notes: 'Moderate EC with elevated magnesium and iron for deep-green foliage and strong essential oil aroma in potted and cut greenhouse herbs.',
        tankA: [
          { name: 'Calcium Nitrate (CaNO₃ — Solid)', amountG: 6800, unit: 'g' },
          { name: 'Potassium Nitrate (KNO₃)', amountG: 2600, unit: 'g' },
          { name: 'Iron Chelate (Fe 11% DTPA)', amountG: 320, unit: 'g' }
        ],
        tankB: [
          { name: 'Potassium Nitrate (KNO₃)', amountG: 2400, unit: 'g' },
          { name: 'Mono Potassium Phosphate (MKP)', amountG: 1600, unit: 'g' },
          { name: 'Magnesium Sulphate (Epsom Salt)', amountG: 3400, unit: 'g' }
        ],
        acidOptions: [
          { name: 'Nitric Acid (67%)', note: 'Standard pH control for vegetative herb production.' },
          { name: 'Phosphoric Acid (75%)', note: 'Alternative if source water alkalinity is moderate.' }
        ],
        traces: [
          { name: 'Manganese Sulphate (MnSO₄)', amountG: 48, unit: 'g' },
          { name: 'Zinc Sulphate (ZnSO₄)', amountG: 16, unit: 'g' },
          { name: 'Boron (Solubor)', amountG: 24, unit: 'g' },
          { name: 'Copper Sulphate (CuSO₄)', amountG: 6, unit: 'g' },
          { name: 'Sodium Molybdate', amountG: 2.5, unit: 'g' }
        ]
      },
      {
        id: 'strawberry-200l',
        name: 'Greenhouse Strawberry & Berry (Low-EC Fruiting A+B)',
        cropIds: ['strawberry', 'berry', 'strawberries', 'raspberry'],
        baseTankL: 200,
        defaultInjectorRatio: 100,
        targetEc: '1.2–1.6 mS/cm',
        targetPh: '5.5–5.9',
        notes: 'Salt-sensitive berry recipe with low sodium/chloride tolerance, boosted potassium for Brix/flavor, and adequate boron for uniform pollination.',
        tankA: [
          { name: 'Calcium Nitrate (CaNO₃ — Solid)', amountG: 5600, unit: 'g' },
          { name: 'Potassium Nitrate (KNO₃)', amountG: 2200, unit: 'g' },
          { name: 'Iron Chelate (Fe 11% DTPA)', amountG: 300, unit: 'g' }
        ],
        tankB: [
          { name: 'Potassium Nitrate (KNO₃)', amountG: 2600, unit: 'g' },
          { name: 'Mono Potassium Phosphate (MKP)', amountG: 1600, unit: 'g' },
          { name: 'Potassium Sulphate (K₂SO₄)', amountG: 1200, unit: 'g' },
          { name: 'Magnesium Sulphate (Epsom Salt)', amountG: 3000, unit: 'g' }
        ],
        acidOptions: [
          { name: 'Nitric Acid (67%)', note: 'Keeps substrate pH 5.5–5.8 for iron and manganese availability.' },
          { name: 'Sulphuric Acid (38%)', note: 'Useful when extra nitrate causes overly vegetative runners.' }
        ],
        traces: [
          { name: 'Manganese Sulphate (MnSO₄)', amountG: 50, unit: 'g' },
          { name: 'Zinc Sulphate (ZnSO₄)', amountG: 18, unit: 'g' },
          { name: 'Boron (Solubor)', amountG: 30, unit: 'g' },
          { name: 'Copper Sulphate (CuSO₄)', amountG: 6, unit: 'g' },
          { name: 'Sodium Molybdate', amountG: 3, unit: 'g' }
        ]
      },
      {
        id: 'propagation-plugs-200l',
        name: 'Propagation, Plugs & Cuttings (Starter A+B)',
        cropIds: ['propagation', 'plugs', 'seedlings', 'cuttings', 'starter'],
        baseTankL: 200,
        defaultInjectorRatio: 100,
        targetEc: '0.8–1.2 mS/cm',
        targetPh: '5.6–6.0',
        notes: 'Gentle low-EC starter feed for plug trays and rooted cuttings; prevents root burn while supplying calcium and phosphorus for rapid rooting.',
        tankA: [
          { name: 'Calcium Nitrate (CaNO₃ — Solid)', amountG: 4400, unit: 'g' },
          { name: 'Potassium Nitrate (KNO₃)', amountG: 1500, unit: 'g' },
          { name: 'Iron Chelate (Fe 11% DTPA)', amountG: 200, unit: 'g' }
        ],
        tankB: [
          { name: 'Potassium Nitrate (KNO₃)', amountG: 1400, unit: 'g' },
          { name: 'Mono Potassium Phosphate (MKP)', amountG: 1400, unit: 'g' },
          { name: 'Magnesium Sulphate (Epsom Salt)', amountG: 2200, unit: 'g' }
        ],
        acidOptions: [
          { name: 'Phosphoric Acid (75%)', note: 'Gentle acidification plus starter phosphorus for root initiation.' },
          { name: 'Nitric Acid (67%)', note: 'Alternative for high-alkalinity well water.' }
        ],
        traces: [
          { name: 'Manganese Sulphate (MnSO₄)', amountG: 32, unit: 'g' },
          { name: 'Zinc Sulphate (ZnSO₄)', amountG: 12, unit: 'g' },
          { name: 'Boron (Solubor)', amountG: 18, unit: 'g' },
          { name: 'Copper Sulphate (CuSO₄)', amountG: 4, unit: 'g' },
          { name: 'Sodium Molybdate', amountG: 2, unit: 'g' }
        ]
      },
      {
        id: 'bedding-baskets-200l',
        name: 'Bedding Plants & Hanging Baskets (Constant Feed A+B)',
        cropIds: ['bedding', 'bedding-cut', 'hanging-baskets', 'annuals', 'petunia', 'geranium'],
        baseTankL: 200,
        defaultInjectorRatio: 100,
        targetEc: '1.5–2.1 mS/cm',
        targetPh: '5.5–5.9',
        notes: 'High-iron constant liquid feed tailored for petunias, calibrachoa, geraniums, and mixed spring baskets to prevent upper-leaf iron chlorosis.',
        tankA: [
          { name: 'Calcium Nitrate (CaNO₃ — Solid)', amountG: 7200, unit: 'g' },
          { name: 'Potassium Nitrate (KNO₃)', amountG: 3000, unit: 'g' },
          { name: 'Iron Chelate (Fe 11% DTPA / EDDHA)', amountG: 420, unit: 'g' }
        ],
        tankB: [
          { name: 'Potassium Nitrate (KNO₃)', amountG: 2600, unit: 'g' },
          { name: 'Mono Potassium Phosphate (MKP)', amountG: 1800, unit: 'g' },
          { name: 'Magnesium Sulphate (Epsom Salt)', amountG: 3400, unit: 'g' }
        ],
        acidOptions: [
          { name: 'Sulphuric Acid (38%)', note: 'Keeps pH 5.5–5.8 for iron-hungry calibrachoa and petunia baskets.' },
          { name: 'Nitric Acid (67%)', note: 'Use when extra nitrate nitrogen is desired for vigorous spring growth.' }
        ],
        traces: [
          { name: 'Manganese Sulphate (MnSO₄)', amountG: 52, unit: 'g' },
          { name: 'Zinc Sulphate (ZnSO₄)', amountG: 18, unit: 'g' },
          { name: 'Boron (Solubor)', amountG: 26, unit: 'g' },
          { name: 'Copper Sulphate (CuSO₄)', amountG: 7, unit: 'g' },
          { name: 'Sodium Molybdate', amountG: 3, unit: 'g' }
        ]
      }
    ],

    waterTempGuide: [
      {
        id: 'cold-shock',
        rangeC: '< 10 °C',
        status: 'danger',
        label: 'Root Shock & Stunted Uptake',
        detail: 'Cold municipal or well water shocks warm-season roots (tomato, pepper, cucumber, poinsettia), stalls phosphorus uptake, and slows growth. Temper via mixing tank or heat exchanger.'
      },
      {
        id: 'min-prop',
        rangeC: '12–17 °C',
        status: 'caution',
        label: 'Minimum for Propagation & Cool Crops',
        detail: '12 °C is the floor for misting cuttings and cool-season bedding crops; still sub-optimal for warm hydroponic vegetables.'
      },
      {
        id: 'optimal',
        rangeC: '18–21 °C',
        status: 'optimal',
        label: 'Optimal Root-Zone & Dissolved O₂ Balance',
        detail: 'Ideal irrigation water temperature for commercial BC greenhouse crops: maximizes nutrient uptake while retaining healthy dissolved oxygen (~8.8–9.5 mg/L).'
      },
      {
        id: 'warm-pythium',
        rangeC: '> 22–24 °C',
        status: 'danger',
        label: 'Low Dissolved O₂ & Pythium Risk',
        detail: 'Warm nutrient solution holds less oxygen and accelerates Pythium and Phytophthora root rot. Shade holding tanks and flush sun-heated black drip lines.'
      }
    ],

    ipmMatrix: [
      {
        id: 'whitefly',
        pest: 'Whitefly (Greenhouse & Silverleaf)',
        beneficials: [
          'Encarsia formosa **(Whitefly Parasitic Wasp)**',
          'Eretmocerus eremicus **(Silverleaf Whitefly Parasite)**',
          'Amblyseius swirskii **(Swirskii Predatory Mite)**',
          'Delphastus catalinae **(Whitefly Predator Beetle)**'
        ],
        stickyCardThreshold: 'Yellow cards: >2–5 adults/card/wk triggers increased parasitoid release; inspect upper-canopy leaf undersides.',
        climateTrigger: 'Warm, calm canopies (22–28 °C) accelerate reproduction; Encarsia slows below 18 °C.'
      },
      {
        id: 'thrips',
        pest: 'Western Flower Thrips',
        beneficials: [
          'Neoseiulus cucumeris **(Cucumeris Predatory Mite)**',
          'Amblyseius swirskii **(Swirskii Predatory Mite)**',
          'Orius insidiosus **(Minute Pirate Bug)**',
          'Stratiolaelaps scimitus **(Soil Predatory Mite)**'
        ],
        stickyCardThreshold: 'Blue or yellow cards: >5–10/card/wk (or >1/flower tap) requires action; vector for TSWV/INSV.',
        climateTrigger: 'Hot, dry air (high VPD >1.2 kPa) and open vents during spring weed bloom drive mass immigration.'
      },
      {
        id: 'spider-mite',
        pest: 'Two-Spotted Spider Mite',
        beneficials: [
          'Phytoseiulus persimilis **(Persimilis Predatory Mite)**',
          'Neoseiulus californicus **(Californicus Predatory Mite)**',
          'Feltiella acarisuga **(Spider Mite Predatory Midge)**'
        ],
        stickyCardThreshold: 'Not caught on sticky cards — scout leaf undersides for stippling/webbing; release immediately at first hotspot.',
        climateTrigger: 'Hot, dry microclimates (high VPD, RH <55%) near heating pipes or south-facing gable walls.'
      },
      {
        id: 'aphids',
        pest: 'Aphids (Green Peach, Melon, Foxglove)',
        beneficials: [
          'Aphidius colemani **(Aphid Parasitic Wasp)**',
          'Aphidius ervi **(Large Aphid Parasitic Wasp)**',
          'Aphidoletes aphidimyza **(Aphid Predatory Midge)**',
          'Chrysoperla carnea **(Green Lacewing)**'
        ],
        stickyCardThreshold: 'Yellow cards catch winged alates (>1–2/card/wk = early immigration); scout soft shoot tips for colonies.',
        climateTrigger: 'Excessive nitrogen (lush, soft growth) and mild spring temperatures (18–24 °C).'
      },
      {
        id: 'fungus-gnats',
        pest: 'Fungus Gnats',
        beneficials: [
          'Stratiolaelaps scimitus **(Soil Predatory Mite)**',
          'Steinernema feltiae **(Beneficial Nematode)**',
          'Dalotia coriaria **(Rove Beetle)**'
        ],
        stickyCardThreshold: 'Yellow cards placed horizontally at media level: >10–15 adults/card/wk (lower in propagation benches).',
        climateTrigger: 'Saturated media, algae growth on benches/floors, high RH (>85%), and warm organic substrates.'
      },
      {
        id: 'lygus-bug',
        pest: 'Lygus Bug (Tarnished Plant Bug)',
        beneficials: [
          'Orius insidiosus **(Minute Pirate Bug)**',
          'Dicyphus hesperus **(Mirid Predatory Bug)**'
        ],
        stickyCardThreshold: 'White or yellow cards near vents: any catch (>1/card) warrants immediate inspection of pepper/cucumber growing tips.',
        climateTrigger: 'Enters through unscreened vents in warm late spring/summer when nearby field weeds dry down or are mowed.'
      },
      {
        id: 'cabbage-looper',
        pest: 'Cabbage Looper (Trichoplusia ni)',
        beneficials: [
          'Trichogramma brassicae **(Egg Parasitic Wasp)**',
          'Cotesia marginiventris **(Caterpillar Parasitic Wasp)**',
          'Bacillus thuringiensis kurstaki **(Bt-k Bioinsecticide)**'
        ],
        stickyCardThreshold: 'Pheromone traps: >2–5 moths/trap/wk triggers Bt-k spray and Trichogramma cards before larvae hatch.',
        climateTrigger: 'Warm summer evenings with open roof vents; moths fly in at dusk attracted to supplemental lights.'
      }
    ],

    // Backward-compatible alias for any existing references
    poinsettiaRecipe200L: {
      title: 'Commercial Floriculture 200 L Stock Tank Recipe (100 L A + 100 L B)',
      tankA: [
        { name: 'Calcium Nitrate (CaNO₃ — Solid)', amount: '7.8 kg' },
        { name: 'Potassium Nitrate (KNO₃)', amount: '3.5 kg' },
        { name: 'Iron Chelate (Fe 11%)', amount: '430 g' }
      ],
      tankB: [
        { name: 'Potassium Sulphate (K₂SO₄)', amount: '360 g' },
        { name: 'Mono Potassium Phosphate (MKP)', amount: '1.2 kg' },
        { name: 'Ammonium Nitrate (NH₄NO₃)', amount: '650 g' },
        { name: 'Magnesium Sulphate (Epsom Salt)', amount: '3.9 kg' }
      ],
      traces: [
        { name: 'Manganese Sulphate (MnSO₄)', amount: '73 g' },
        { name: 'Zinc Sulphate (ZnSO₄)', amount: '11 g' },
        { name: 'Boron (Solubor)', amount: '20 g' },
        { name: 'Copper Sulphate (CuSO₄)', amount: '10 g' },
        { name: 'Sodium Molybdate (Liquid)', amount: '7 mL' }
      ]
    }
  };
})();
