# 分场景门禁

单位为毫秒。每行按同场景两侧中位数判断，变化大于 5% 时追加一次等量确认。

| 场景 | 基线 P50 / P95 | 当前 P50 / P95 | P50 增量 | 变化 | 样本对 | 复核变化 | 结论 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| build:weapp-vite-tailwindcss-tdesign-template:first | 4784.81 / 5034.76 ms | 4192.53 / 4473.21 ms | -592.28 ms | 🟢 -12.38% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-tailwindcss-tdesign-template:repeat | 4229.60 / 4407.92 ms | 3820.59 / 3913.31 ms | -409.01 ms | 🟢 -9.67% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 327.04 / 363.95 ms | 287.07 / 320.92 ms | -39.97 ms | 🟢 -12.22% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 297.32 / 328.72 ms | 323.69 / 353.12 ms | 26.37 ms | 🔴 8.87% | 20 | 🔴 9.95% | 🔴 regression |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 271.49 / 357.33 ms | 272.96 / 292.03 ms | 1.47 ms | 0.54% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 319.12 / 357.67 ms | 206.80 / 322.94 ms | -112.32 ms | 🟢 -35.20% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 394.62 / 461.59 ms | 284.18 / 301.81 ms | -110.44 ms | 🟢 -27.99% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 361.33 / 402.78 ms | 317.27 / 333.70 ms | -44.05 ms | 🟢 -12.19% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 313.11 / 406.80 ms | 290.16 / 314.81 ms | -22.96 ms | 🟢 -7.33% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 361.52 / 378.16 ms | 314.75 / 352.70 ms | -46.77 ms | 🟢 -12.94% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 317.26 / 406.21 ms | 314.85 / 352.33 ms | -2.41 ms | 🟢 -0.76% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 332.39 / 364.82 ms | 312.85 / 323.87 ms | -19.55 ms | 🟢 -5.88% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 314.43 / 430.52 ms | 301.73 / 364.13 ms | -12.70 ms | 🟢 -4.04% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 340.46 / 366.49 ms | 316.26 / 322.11 ms | -24.20 ms | 🟢 -7.11% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 268.37 / 376.14 ms | 269.12 / 301.73 ms | 0.76 ms | 0.28% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 317.18 / 326.30 ms | 199.50 / 211.97 ms | -117.69 ms | 🟢 -37.10% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 288.56 / 357.63 ms | 273.98 / 290.82 ms | -14.58 ms | 🟢 -5.05% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 312.60 / 326.41 ms | 192.29 / 246.64 ms | -120.31 ms | 🟢 -38.49% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 764.74 / 839.88 ms | 696.65 / 770.20 ms | -68.09 ms | 🟢 -8.90% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 353.00 / 434.74 ms | 339.05 / 380.12 ms | -13.95 ms | 🟢 -3.95% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 344.28 / 372.30 ms | 272.98 / 343.19 ms | -71.31 ms | 🟢 -20.71% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 286.02 / 324.08 ms | 211.75 / 315.71 ms | -74.27 ms | 🟢 -25.97% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 397.07 / 417.55 ms | 285.77 / 328.89 ms | -111.30 ms | 🟢 -28.03% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 344.69 / 354.51 ms | 302.40 / 311.18 ms | -42.28 ms | 🟢 -12.27% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 338.86 / 414.77 ms | 307.71 / 338.40 ms | -31.15 ms | 🟢 -9.19% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 344.44 / 352.75 ms | 306.67 / 313.17 ms | -37.77 ms | 🟢 -10.97% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 400.96 / 424.00 ms | 302.66 / 354.66 ms | -98.30 ms | 🟢 -24.52% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 343.83 / 352.75 ms | 297.93 / 318.90 ms | -45.91 ms | 🟢 -13.35% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 300.69 / 424.52 ms | 299.28 / 369.03 ms | -1.41 ms | 🟢 -0.47% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 345.77 / 350.03 ms | 295.47 / 315.96 ms | -50.30 ms | 🟢 -14.55% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 378.38 / 389.01 ms | 271.38 / 342.07 ms | -107.00 ms | 🟢 -28.28% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 298.72 / 317.01 ms | 205.47 / 215.15 ms | -93.24 ms | 🟢 -31.21% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 357.66 / 382.97 ms | 273.79 / 364.97 ms | -83.87 ms | 🟢 -23.45% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 300.08 / 318.96 ms | 200.93 / 214.84 ms | -99.15 ms | 🟢 -33.04% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-template:first | 1164.07 / 1271.12 ms | 1129.81 / 1202.62 ms | -34.26 ms | 🟢 -2.94% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-template:repeat | 1165.96 / 1210.66 ms | 1116.90 / 1236.00 ms | -49.06 ms | 🟢 -4.21% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:edit | 288.53 / 341.79 ms | 202.04 / 267.41 ms | -86.48 ms | 🟢 -29.97% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:restore | 217.15 / 259.90 ms | 216.09 / 243.96 ms | -1.06 ms | 🟢 -0.49% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:edit | 294.30 / 315.07 ms | 183.11 / 298.73 ms | -111.20 ms | 🟢 -37.78% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:restore | 214.00 / 219.97 ms | 213.51 / 233.62 ms | -0.50 ms | 🟢 -0.23% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:edit | 274.92 / 329.37 ms | 270.59 / 285.97 ms | -4.32 ms | 🟢 -1.57% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:restore | 201.23 / 276.96 ms | 215.45 / 258.70 ms | 14.22 ms | 🔴 7.07% | 20 | 🔴 -0.91% | 🔴 unstable |
| hmr:classic:weapp-vite-template:native-page-script:repeat:edit | 302.24 / 309.53 ms | 178.45 / 281.53 ms | -123.79 ms | 🟢 -40.96% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:restore | 213.56 / 220.31 ms | 216.22 / 228.06 ms | 2.66 ms | 1.25% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:edit | 298.29 / 315.98 ms | 190.51 / 284.06 ms | -107.78 ms | 🟢 -36.13% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:restore | 215.30 / 245.08 ms | 214.30 / 231.84 ms | -1.00 ms | 🟢 -0.47% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:edit | 296.61 / 304.22 ms | 190.05 / 287.04 ms | -106.56 ms | 🟢 -35.93% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:restore | 214.14 / 230.27 ms | 214.49 / 235.47 ms | 0.35 ms | 0.16% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:edit | 299.19 / 320.03 ms | 186.15 / 295.23 ms | -113.04 ms | 🟢 -37.78% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:restore | 212.07 / 256.17 ms | 210.21 / 216.93 ms | -1.86 ms | 🟢 -0.88% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:edit | 299.72 / 304.61 ms | 178.69 / 273.64 ms | -121.03 ms | 🟢 -40.38% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:restore | 210.91 / 224.06 ms | 209.90 / 218.34 ms | -1.01 ms | 🟢 -0.48% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:edit | 335.99 / 428.59 ms | 290.19 / 340.34 ms | -45.79 ms | 🟢 -13.63% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:restore | 337.49 / 382.23 ms | 244.74 / 338.22 ms | -92.75 ms | 🟢 -27.48% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:edit | 265.89 / 347.90 ms | 264.55 / 274.40 ms | -1.34 ms | 🟢 -0.50% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:restore | 243.73 / 346.79 ms | 209.72 / 215.99 ms | -34.01 ms | 🟢 -13.95% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:edit | 266.87 / 302.41 ms | 272.11 / 291.09 ms | 5.24 ms | 1.96% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:restore | 213.41 / 318.26 ms | 210.15 / 230.46 ms | -3.26 ms | 🟢 -1.53% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:edit | 299.25 / 321.75 ms | 184.58 / 291.21 ms | -114.67 ms | 🟢 -38.32% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:restore | 203.46 / 221.49 ms | 220.22 / 277.03 ms | 16.76 ms | 🔴 8.24% | 20 | 🔴 10.00% | 🔴 regression |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:edit | 295.78 / 343.08 ms | 261.66 / 297.64 ms | -34.12 ms | 🟢 -11.53% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:restore | 215.45 / 272.77 ms | 213.18 / 278.49 ms | -2.27 ms | 🟢 -1.06% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:edit | 294.81 / 301.39 ms | 179.86 / 292.60 ms | -114.94 ms | 🟢 -38.99% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:restore | 210.17 / 218.81 ms | 209.13 / 219.11 ms | -1.03 ms | 🟢 -0.49% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:edit | 295.44 / 303.35 ms | 176.49 / 275.56 ms | -118.95 ms | 🟢 -40.26% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:restore | 214.09 / 243.11 ms | 209.93 / 219.64 ms | -4.15 ms | 🟢 -1.94% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:edit | 300.85 / 319.97 ms | 184.96 / 300.76 ms | -115.89 ms | 🟢 -38.52% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:restore | 214.05 / 321.81 ms | 213.97 / 219.68 ms | -0.08 ms | 🟢 -0.04% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:first | 1162.85 / 1178.69 ms | 1154.96 / 1190.47 ms | -7.89 ms | 🟢 -0.68% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:repeat | 1162.25 / 1242.69 ms | 1155.89 / 1273.13 ms | -6.36 ms | 🟢 -0.55% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:edit | 296.98 / 347.35 ms | 245.34 / 278.91 ms | -51.65 ms | 🟢 -17.39% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:restore | 215.31 / 313.19 ms | 199.20 / 203.85 ms | -16.11 ms | 🟢 -7.48% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:edit | 288.08 / 308.08 ms | 187.51 / 287.44 ms | -100.57 ms | 🟢 -34.91% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:restore | 211.06 / 277.80 ms | 205.74 / 212.86 ms | -5.32 ms | 🟢 -2.52% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:edit | 297.99 / 361.30 ms | 162.87 / 273.23 ms | -135.11 ms | 🟢 -45.34% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:restore | 209.03 / 241.97 ms | 217.49 / 219.74 ms | 8.46 ms | 4.05% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:edit | 298.66 / 312.49 ms | 182.66 / 278.06 ms | -115.99 ms | 🟢 -38.84% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:restore | 214.73 / 233.69 ms | 212.33 / 230.70 ms | -2.40 ms | 🟢 -1.12% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:edit | 297.28 / 322.62 ms | 181.03 / 190.30 ms | -116.24 ms | 🟢 -39.10% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:restore | 209.03 / 236.73 ms | 209.70 / 215.91 ms | 0.68 ms | 0.32% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:edit | 296.75 / 302.92 ms | 177.22 / 201.90 ms | -119.53 ms | 🟢 -40.28% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:restore | 212.09 / 216.13 ms | 210.49 / 229.50 ms | -1.60 ms | 🟢 -0.75% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:edit | 298.52 / 314.65 ms | 184.80 / 267.09 ms | -113.73 ms | 🟢 -38.10% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:restore | 213.64 / 267.55 ms | 212.18 / 215.33 ms | -1.45 ms | 🟢 -0.68% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:edit | 296.19 / 301.85 ms | 179.51 / 213.57 ms | -116.68 ms | 🟢 -39.39% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:restore | 213.15 / 216.29 ms | 211.34 / 217.61 ms | -1.81 ms | 🟢 -0.85% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:edit | 640.69 / 683.91 ms | 576.60 / 675.26 ms | -64.09 ms | 🟢 -10.00% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:restore | 609.90 / 633.20 ms | 497.18 / 586.94 ms | -112.72 ms | 🟢 -18.48% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:edit | 591.29 / 671.63 ms | 484.59 / 579.44 ms | -106.70 ms | 🟢 -18.05% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:restore | 507.77 / 561.59 ms | 483.87 / 520.10 ms | -23.89 ms | 🟢 -4.71% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:edit | 896.57 / 937.50 ms | 661.05 / 754.07 ms | -235.52 ms | 🟢 -26.27% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:restore | 327.23 / 386.50 ms | 247.94 / 328.96 ms | -79.29 ms | 🟢 -24.23% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:edit | 246.14 / 347.70 ms | 257.96 / 275.76 ms | 11.82 ms | 4.80% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:restore | 313.78 / 345.04 ms | 196.93 / 210.41 ms | -116.85 ms | 🟢 -37.24% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:edit | 290.96 / 300.87 ms | 181.13 / 287.28 ms | -109.83 ms | 🟢 -37.75% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:restore | 207.78 / 214.84 ms | 205.81 / 355.44 ms | -1.97 ms | 🟢 -0.95% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:edit | 297.04 / 302.01 ms | 186.09 / 275.24 ms | -110.95 ms | 🟢 -37.35% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:restore | 208.40 / 217.74 ms | 205.29 / 214.76 ms | -3.11 ms | 🟢 -1.49% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:edit | 298.83 / 307.06 ms | 182.65 / 274.46 ms | -116.18 ms | 🟢 -38.88% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:restore | 212.88 / 218.20 ms | 213.40 / 230.26 ms | 0.52 ms | 0.24% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:edit | 296.55 / 349.40 ms | 178.19 / 243.50 ms | -118.36 ms | 🟢 -39.91% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:restore | 210.75 / 280.32 ms | 211.70 / 233.87 ms | 0.95 ms | 0.45% | 20 | 未执行 | ✅ passed |
| auto-build:1:manual:first | 1153.06 / 1203.56 ms | 1102.37 / 1231.94 ms | -50.70 ms | 🟢 -4.40% | 7 | 未执行 | ✅ passed |
| auto-build:1:manual:repeat | 916.07 / 923.98 ms | 881.99 / 944.88 ms | -34.09 ms | 🟢 -3.72% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:edit | 399.41 / 445.62 ms | 384.89 / 405.63 ms | -14.52 ms | 🟢 -3.64% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:restore | 213.15 / 270.31 ms | 175.02 / 188.28 ms | -38.13 ms | 🟢 -17.89% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:edit | 225.32 / 263.05 ms | 135.38 / 247.73 ms | -89.94 ms | 🟢 -39.92% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:restore | 256.89 / 283.66 ms | 211.84 / 240.09 ms | -45.06 ms | 🟢 -17.54% | 20 | 未执行 | ✅ passed |
| auto-build:1:automatic:first | 941.63 / 1022.90 ms | 890.73 / 918.88 ms | -50.90 ms | 🟢 -5.41% | 7 | 未执行 | ✅ passed |
| auto-build:1:automatic:repeat | 937.63 / 994.82 ms | 889.36 / 908.33 ms | -48.27 ms | 🟢 -5.15% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:edit | 392.97 / 444.03 ms | 334.34 / 413.07 ms | -58.63 ms | 🟢 -14.92% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:restore | 271.76 / 289.19 ms | 184.56 / 241.88 ms | -87.20 ms | 🟢 -32.09% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:edit | 224.51 / 280.98 ms | 228.12 / 248.21 ms | 3.62 ms | 1.61% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:restore | 262.61 / 291.61 ms | 232.59 / 253.19 ms | -30.01 ms | 🟢 -11.43% | 20 | 未执行 | ✅ passed |
| auto-build:20:manual:first | 925.66 / 984.44 ms | 885.66 / 907.24 ms | -40.00 ms | 🟢 -4.32% | 7 | 未执行 | ✅ passed |
| auto-build:20:manual:repeat | 925.15 / 981.45 ms | 880.76 / 897.22 ms | -44.39 ms | 🟢 -4.80% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:edit | 442.63 / 505.59 ms | 379.73 / 424.92 ms | -62.90 ms | 🟢 -14.21% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:restore | 284.81 / 294.84 ms | 198.43 / 213.14 ms | -86.38 ms | 🟢 -30.33% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:edit | 201.71 / 241.36 ms | 228.76 / 240.03 ms | 27.05 ms | 🔴 13.41% | 20 | 🔴 8.34% | 🔴 regression |
| auto-hmr:20:manual:repeat:restore | 176.96 / 308.13 ms | 138.34 / 246.45 ms | -38.62 ms | 🟢 -21.82% | 20 | 未执行 | ✅ passed |
| auto-build:20:automatic:first | 976.32 / 1054.30 ms | 893.51 / 924.94 ms | -82.80 ms | 🟢 -8.48% | 7 | 未执行 | ✅ passed |
| auto-build:20:automatic:repeat | 934.57 / 979.17 ms | 899.32 / 1012.78 ms | -35.25 ms | 🟢 -3.77% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:edit | 444.04 / 517.23 ms | 404.70 / 480.51 ms | -39.34 ms | 🟢 -8.86% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:restore | 233.34 / 249.31 ms | 222.47 / 241.97 ms | -10.88 ms | 🟢 -4.66% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:edit | 253.80 / 272.29 ms | 230.40 / 248.25 ms | -23.40 ms | 🟢 -9.22% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:restore | 260.32 / 285.57 ms | 132.42 / 247.55 ms | -127.90 ms | 🟢 -49.13% | 20 | 未执行 | ✅ passed |
| auto-build:50:manual:first | 925.37 / 970.05 ms | 889.87 / 914.53 ms | -35.50 ms | 🟢 -3.84% | 7 | 未执行 | ✅ passed |
| auto-build:50:manual:repeat | 920.70 / 933.48 ms | 884.05 / 924.08 ms | -36.65 ms | 🟢 -3.98% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:edit | 482.37 / 538.78 ms | 400.80 / 484.68 ms | -81.57 ms | 🟢 -16.91% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:restore | 284.67 / 311.21 ms | 201.91 / 230.92 ms | -82.76 ms | 🟢 -29.07% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:repeat:edit | 223.26 / 273.66 ms | 249.98 / 305.36 ms | 26.73 ms | 🔴 11.97% | 20 | 🔴 1.25% | 🔴 unstable |
| auto-hmr:50:manual:repeat:restore | 240.36 / 340.68 ms | 187.44 / 243.88 ms | -52.92 ms | 🟢 -22.02% | 20 | 未执行 | ✅ passed |
| auto-build:50:automatic:first | 943.51 / 969.75 ms | 903.40 / 920.92 ms | -40.11 ms | 🟢 -4.25% | 7 | 未执行 | ✅ passed |
| auto-build:50:automatic:repeat | 930.03 / 936.07 ms | 898.87 / 1027.15 ms | -31.16 ms | 🟢 -3.35% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:edit | 520.33 / 703.63 ms | 485.18 / 526.17 ms | -35.15 ms | 🟢 -6.75% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:restore | 225.85 / 248.78 ms | 217.79 / 235.10 ms | -8.06 ms | 🟢 -3.57% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:edit | 212.29 / 236.15 ms | 161.37 / 243.27 ms | -50.93 ms | 🟢 -23.99% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:restore | 236.73 / 304.00 ms | 222.98 / 245.33 ms | -13.74 ms | 🟢 -5.81% | 20 | 未执行 | ✅ passed |
| auto-build:69:manual:first | 925.85 / 1025.42 ms | 889.58 / 1024.79 ms | -36.27 ms | 🟢 -3.92% | 7 | 未执行 | ✅ passed |
| auto-build:69:manual:repeat | 922.10 / 984.70 ms | 890.76 / 979.45 ms | -31.35 ms | 🟢 -3.40% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:edit | 528.83 / 553.63 ms | 430.22 / 518.05 ms | -98.61 ms | 🟢 -18.65% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:restore | 290.62 / 299.17 ms | 211.73 / 276.99 ms | -78.89 ms | 🟢 -27.15% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:edit | 222.58 / 237.14 ms | 220.96 / 230.56 ms | -1.62 ms | 🟢 -0.73% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:restore | 245.62 / 336.42 ms | 164.79 / 283.36 ms | -80.83 ms | 🟢 -32.91% | 20 | 未执行 | ✅ passed |
| auto-build:69:automatic:first | 937.86 / 1021.67 ms | 907.43 / 976.11 ms | -30.44 ms | 🟢 -3.25% | 7 | 未执行 | ✅ passed |
| auto-build:69:automatic:repeat | 941.07 / 976.16 ms | 905.76 / 964.90 ms | -35.31 ms | 🟢 -3.75% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:edit | 517.37 / 601.24 ms | 541.12 / 636.24 ms | 23.75 ms | 4.59% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:restore | 232.20 / 280.18 ms | 220.71 / 234.06 ms | -11.48 ms | 🟢 -4.95% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:edit | 229.83 / 314.66 ms | 225.19 / 238.34 ms | -4.64 ms | 🟢 -2.02% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:restore | 225.31 / 294.54 ms | 178.83 / 244.28 ms | -46.48 ms | 🟢 -20.63% | 20 | 未执行 | ✅ passed |
