# 分场景门禁

单位为毫秒。每行按同场景两侧中位数判断，变化大于 5% 时追加一次等量确认。

| 场景 | 基线 P50 / P95 | 当前 P50 / P95 | P50 增量 | 变化 | 样本对 | 复核变化 | 结论 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| build:weapp-vite-tailwindcss-tdesign-template:first | 4857.73 / 5026.36 ms | 3479.27 / 3820.22 ms | -1378.46 ms | 🟢 -28.38% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-tailwindcss-tdesign-template:repeat | 4255.52 / 4426.69 ms | 3323.18 / 3393.37 ms | -932.33 ms | 🟢 -21.91% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 350.95 / 386.29 ms | 266.67 / 316.46 ms | -84.28 ms | 🟢 -24.02% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 290.79 / 317.35 ms | 315.95 / 324.05 ms | 25.15 ms | 🔴 8.65% | 20 | 🔴 9.08% | 🔴 regression |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 271.75 / 366.33 ms | 265.91 / 297.16 ms | -5.84 ms | 🟢 -2.15% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 322.51 / 337.43 ms | 189.16 / 243.34 ms | -133.36 ms | 🟢 -41.35% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 403.72 / 429.15 ms | 272.09 / 293.98 ms | -131.63 ms | 🟢 -32.60% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 353.52 / 368.67 ms | 236.60 / 365.22 ms | -116.93 ms | 🟢 -33.07% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 311.22 / 411.19 ms | 294.24 / 345.62 ms | -16.98 ms | 🟢 -5.46% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 361.13 / 370.41 ms | 227.17 / 323.75 ms | -133.96 ms | 🟢 -37.09% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 317.88 / 345.80 ms | 294.50 / 309.70 ms | -23.38 ms | 🟢 -7.35% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 340.91 / 365.67 ms | 234.46 / 317.39 ms | -106.46 ms | 🟢 -31.23% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 320.61 / 423.50 ms | 292.54 / 303.38 ms | -28.07 ms | 🟢 -8.75% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 318.37 / 373.51 ms | 224.03 / 314.49 ms | -94.34 ms | 🟢 -29.63% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 271.23 / 382.99 ms | 252.06 / 270.74 ms | -19.17 ms | 🟢 -7.07% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 318.20 / 335.44 ms | 186.08 / 313.66 ms | -132.12 ms | 🟢 -41.52% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 281.50 / 370.54 ms | 272.65 / 290.71 ms | -8.86 ms | 🟢 -3.15% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 316.63 / 326.33 ms | 187.51 / 307.99 ms | -129.12 ms | 🟢 -40.78% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 786.15 / 847.01 ms | 705.33 / 759.13 ms | -80.81 ms | 🟢 -10.28% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 370.79 / 436.70 ms | 298.57 / 396.86 ms | -72.22 ms | 🟢 -19.48% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 347.99 / 371.64 ms | 271.42 / 345.52 ms | -76.57 ms | 🟢 -22.00% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 289.97 / 445.94 ms | 203.24 / 315.60 ms | -86.74 ms | 🟢 -29.91% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 404.53 / 442.89 ms | 281.14 / 401.82 ms | -123.39 ms | 🟢 -30.50% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 298.10 / 360.37 ms | 291.70 / 318.66 ms | -6.40 ms | 🟢 -2.15% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 413.86 / 471.45 ms | 289.34 / 357.69 ms | -124.52 ms | 🟢 -30.09% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 338.09 / 369.88 ms | 255.64 / 358.03 ms | -82.45 ms | 🟢 -24.39% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 412.78 / 445.78 ms | 292.59 / 362.72 ms | -120.19 ms | 🟢 -29.12% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 334.24 / 362.64 ms | 232.75 / 341.96 ms | -101.49 ms | 🟢 -30.36% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 407.93 / 470.42 ms | 291.46 / 312.59 ms | -116.47 ms | 🟢 -28.55% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 341.81 / 356.84 ms | 258.37 / 306.05 ms | -83.43 ms | 🟢 -24.41% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 379.05 / 395.57 ms | 254.87 / 317.25 ms | -124.18 ms | 🟢 -32.76% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 304.39 / 371.48 ms | 186.32 / 324.88 ms | -118.08 ms | 🟢 -38.79% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 336.39 / 390.49 ms | 267.66 / 286.62 ms | -68.74 ms | 🟢 -20.43% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 303.83 / 336.57 ms | 185.52 / 300.51 ms | -118.31 ms | 🟢 -38.94% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-template:first | 1165.87 / 1187.79 ms | 1140.46 / 1244.57 ms | -25.41 ms | 🟢 -2.18% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-template:repeat | 1159.86 / 1263.57 ms | 1126.28 / 1138.88 ms | -33.58 ms | 🟢 -2.90% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:edit | 266.99 / 318.32 ms | 221.92 / 270.86 ms | -45.07 ms | 🟢 -16.88% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:restore | 217.09 / 234.60 ms | 210.51 / 224.37 ms | -6.58 ms | 🟢 -3.03% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:edit | 286.53 / 308.68 ms | 178.99 / 280.17 ms | -107.54 ms | 🟢 -37.53% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:restore | 212.81 / 228.49 ms | 212.78 / 253.17 ms | -0.02 ms | 🟢 -0.01% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:edit | 268.65 / 294.35 ms | 257.14 / 273.40 ms | -11.52 ms | 🟢 -4.29% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:restore | 208.51 / 228.76 ms | 214.53 / 231.12 ms | 6.02 ms | 2.89% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:edit | 298.79 / 315.55 ms | 181.14 / 278.58 ms | -117.65 ms | 🟢 -39.38% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:restore | 214.27 / 236.44 ms | 216.36 / 240.78 ms | 2.09 ms | 0.98% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:edit | 297.40 / 310.04 ms | 185.07 / 265.74 ms | -112.33 ms | 🟢 -37.77% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:restore | 210.62 / 237.20 ms | 211.16 / 216.77 ms | 0.54 ms | 0.26% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:edit | 294.14 / 305.67 ms | 180.21 / 295.98 ms | -113.93 ms | 🟢 -38.73% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:restore | 208.50 / 216.82 ms | 209.34 / 225.57 ms | 0.84 ms | 0.40% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:edit | 298.73 / 365.88 ms | 175.52 / 274.01 ms | -123.21 ms | 🟢 -41.25% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:restore | 212.74 / 296.27 ms | 205.24 / 213.54 ms | -7.51 ms | 🟢 -3.53% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:edit | 298.59 / 317.06 ms | 180.47 / 266.36 ms | -118.11 ms | 🟢 -39.56% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:restore | 211.23 / 218.40 ms | 210.96 / 219.41 ms | -0.27 ms | 🟢 -0.13% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:edit | 401.00 / 521.76 ms | 316.53 / 372.90 ms | -84.47 ms | 🟢 -21.06% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:restore | 335.58 / 379.72 ms | 263.20 / 326.29 ms | -72.39 ms | 🟢 -21.57% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:edit | 259.10 / 307.36 ms | 247.89 / 274.12 ms | -11.21 ms | 🟢 -4.33% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:restore | 256.31 / 341.85 ms | 202.53 / 218.03 ms | -53.78 ms | 🟢 -20.98% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:edit | 270.40 / 307.83 ms | 266.18 / 284.12 ms | -4.21 ms | 🟢 -1.56% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:restore | 214.59 / 234.53 ms | 216.56 / 241.07 ms | 1.98 ms | 0.92% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:edit | 291.95 / 317.59 ms | 172.55 / 282.23 ms | -119.40 ms | 🟢 -40.90% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:restore | 207.35 / 226.71 ms | 207.33 / 219.60 ms | -0.01 ms | 🟢 -0.01% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:edit | 293.84 / 320.02 ms | 211.94 / 280.25 ms | -81.90 ms | 🟢 -27.87% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:restore | 209.50 / 324.92 ms | 211.27 / 256.13 ms | 1.77 ms | 0.85% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:edit | 297.23 / 324.83 ms | 175.30 / 271.98 ms | -121.93 ms | 🟢 -41.02% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:restore | 208.86 / 227.98 ms | 210.07 / 225.03 ms | 1.20 ms | 0.58% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:edit | 292.07 / 299.88 ms | 175.95 / 266.49 ms | -116.12 ms | 🟢 -39.76% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:restore | 211.68 / 245.78 ms | 208.78 / 224.88 ms | -2.90 ms | 🟢 -1.37% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:edit | 293.15 / 316.52 ms | 181.80 / 286.62 ms | -111.35 ms | 🟢 -37.98% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:restore | 210.01 / 217.17 ms | 207.81 / 217.37 ms | -2.19 ms | 🟢 -1.04% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:first | 1182.43 / 1186.72 ms | 1164.59 / 1199.29 ms | -17.84 ms | 🟢 -1.51% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:repeat | 1173.76 / 1236.50 ms | 1165.96 / 1175.53 ms | -7.80 ms | 🟢 -0.66% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:edit | 263.67 / 344.51 ms | 241.37 / 259.64 ms | -22.30 ms | 🟢 -8.46% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:restore | 221.28 / 305.96 ms | 193.91 / 203.17 ms | -27.36 ms | 🟢 -12.37% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:edit | 285.33 / 319.71 ms | 183.57 / 320.23 ms | -101.77 ms | 🟢 -35.67% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:restore | 213.45 / 311.36 ms | 203.30 / 225.31 ms | -10.14 ms | 🟢 -4.75% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:edit | 288.88 / 307.02 ms | 163.52 / 279.02 ms | -125.36 ms | 🟢 -43.39% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:restore | 209.41 / 300.48 ms | 212.79 / 225.77 ms | 3.38 ms | 1.62% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:edit | 296.45 / 308.86 ms | 186.02 / 257.81 ms | -110.43 ms | 🟢 -37.25% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:restore | 211.45 / 305.48 ms | 200.98 / 225.91 ms | -10.48 ms | 🟢 -4.96% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:edit | 292.49 / 303.15 ms | 177.77 / 210.96 ms | -114.72 ms | 🟢 -39.22% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:restore | 212.00 / 253.94 ms | 209.32 / 215.67 ms | -2.68 ms | 🟢 -1.26% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:edit | 291.85 / 304.90 ms | 178.71 / 284.52 ms | -113.14 ms | 🟢 -38.77% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:restore | 209.69 / 323.75 ms | 209.11 / 212.04 ms | -0.58 ms | 🟢 -0.28% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:edit | 291.36 / 297.62 ms | 184.19 / 190.08 ms | -107.17 ms | 🟢 -36.78% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:restore | 210.67 / 230.66 ms | 209.80 / 213.06 ms | -0.87 ms | 🟢 -0.41% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:edit | 292.97 / 303.34 ms | 179.49 / 189.23 ms | -113.48 ms | 🟢 -38.73% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:restore | 212.34 / 232.67 ms | 211.77 / 230.69 ms | -0.57 ms | 🟢 -0.27% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:edit | 661.57 / 716.36 ms | 449.51 / 509.40 ms | -212.06 ms | 🟢 -32.05% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:restore | 579.64 / 626.89 ms | 302.42 / 423.34 ms | -277.22 ms | 🟢 -47.83% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:edit | 575.54 / 627.63 ms | 335.97 / 406.90 ms | -239.57 ms | 🟢 -41.63% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:restore | 537.47 / 662.88 ms | 367.58 / 456.99 ms | -169.89 ms | 🟢 -31.61% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:edit | 900.30 / 967.24 ms | 677.77 / 781.21 ms | -222.53 ms | 🟢 -24.72% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:restore | 321.47 / 549.29 ms | 238.87 / 328.06 ms | -82.60 ms | 🟢 -25.69% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:edit | 254.93 / 350.57 ms | 246.41 / 287.53 ms | -8.51 ms | 🟢 -3.34% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:restore | 315.62 / 422.25 ms | 200.62 / 253.41 ms | -115.00 ms | 🟢 -36.44% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:edit | 282.90 / 301.00 ms | 185.46 / 291.82 ms | -97.44 ms | 🟢 -34.44% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:restore | 208.10 / 298.33 ms | 207.40 / 213.63 ms | -0.70 ms | 🟢 -0.34% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:edit | 295.54 / 309.38 ms | 185.24 / 273.88 ms | -110.30 ms | 🟢 -37.32% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:restore | 205.72 / 213.47 ms | 202.22 / 211.13 ms | -3.50 ms | 🟢 -1.70% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:edit | 293.40 / 308.70 ms | 178.62 / 274.24 ms | -114.78 ms | 🟢 -39.12% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:restore | 210.34 / 313.32 ms | 211.21 / 223.64 ms | 0.87 ms | 0.41% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:edit | 298.51 / 316.48 ms | 178.10 / 265.44 ms | -120.41 ms | 🟢 -40.34% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:restore | 207.04 / 216.17 ms | 210.79 / 222.09 ms | 3.75 ms | 1.81% | 20 | 未执行 | ✅ passed |
| auto-build:1:manual:first | 1275.86 / 1334.63 ms | 1152.73 / 1577.89 ms | -123.14 ms | 🟢 -9.65% | 7 | 未执行 | ✅ passed |
| auto-build:1:manual:repeat | 951.46 / 1009.42 ms | 907.42 / 956.36 ms | -44.04 ms | 🟢 -4.63% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:edit | 428.42 / 520.61 ms | 379.90 / 419.29 ms | -48.51 ms | 🟢 -11.32% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:restore | 255.59 / 266.67 ms | 156.56 / 166.54 ms | -99.03 ms | 🟢 -38.75% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:edit | 217.45 / 236.88 ms | 113.66 / 237.43 ms | -103.79 ms | 🟢 -47.73% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:restore | 247.55 / 317.36 ms | 117.80 / 234.36 ms | -129.75 ms | 🟢 -52.41% | 20 | 未执行 | ✅ passed |
| auto-build:1:automatic:first | 983.92 / 1008.29 ms | 955.31 / 1030.25 ms | -28.61 ms | 🟢 -2.91% | 7 | 未执行 | ✅ passed |
| auto-build:1:automatic:repeat | 992.01 / 1186.25 ms | 948.51 / 1141.82 ms | -43.50 ms | 🟢 -4.39% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:edit | 383.11 / 476.30 ms | 415.10 / 483.96 ms | 32.00 ms | 🔴 8.35% | 20 | 🔴 -4.52% | 🔴 unstable |
| auto-hmr:1:automatic:first:restore | 260.42 / 291.22 ms | 158.56 / 213.49 ms | -101.86 ms | 🟢 -39.11% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:edit | 241.01 / 385.46 ms | 113.23 / 234.45 ms | -127.78 ms | 🟢 -53.02% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:restore | 224.31 / 314.88 ms | 123.81 / 220.73 ms | -100.50 ms | 🟢 -44.80% | 20 | 未执行 | ✅ passed |
| auto-build:20:manual:first | 967.51 / 1015.99 ms | 1010.73 / 1072.70 ms | 43.23 ms | 4.47% | 7 | 未执行 | ✅ passed |
| auto-build:20:manual:repeat | 983.23 / 1160.51 ms | 922.26 / 1316.47 ms | -60.97 ms | 🟢 -6.20% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:edit | 472.16 / 510.57 ms | 398.23 / 457.40 ms | -73.93 ms | 🟢 -15.66% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:restore | 272.92 / 362.62 ms | 165.87 / 182.40 ms | -107.04 ms | 🟢 -39.22% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:edit | 223.95 / 240.33 ms | 116.56 / 230.10 ms | -107.40 ms | 🟢 -47.96% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:restore | 205.06 / 315.68 ms | 119.86 / 163.92 ms | -85.21 ms | 🟢 -41.55% | 20 | 未执行 | ✅ passed |
| auto-build:20:automatic:first | 965.02 / 1001.76 ms | 942.57 / 1144.60 ms | -22.46 ms | 🟢 -2.33% | 7 | 未执行 | ✅ passed |
| auto-build:20:automatic:repeat | 953.65 / 1164.79 ms | 943.79 / 959.54 ms | -9.86 ms | 🟢 -1.03% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:edit | 450.65 / 633.73 ms | 417.06 / 446.42 ms | -33.59 ms | 🟢 -7.45% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:restore | 221.28 / 286.61 ms | 202.83 / 224.56 ms | -18.45 ms | 🟢 -8.34% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:edit | 213.31 / 240.09 ms | 178.78 / 235.00 ms | -34.52 ms | 🟢 -16.19% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:restore | 233.25 / 302.80 ms | 112.05 / 234.23 ms | -121.20 ms | 🟢 -51.96% | 20 | 未执行 | ✅ passed |
| auto-build:50:manual:first | 967.87 / 992.50 ms | 944.46 / 1013.38 ms | -23.41 ms | 🟢 -2.42% | 7 | 未执行 | ✅ passed |
| auto-build:50:manual:repeat | 980.24 / 1027.22 ms | 946.74 / 1094.96 ms | -33.50 ms | 🟢 -3.42% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:edit | 480.56 / 549.68 ms | 438.21 / 486.31 ms | -42.35 ms | 🟢 -8.81% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:restore | 287.05 / 306.66 ms | 185.41 / 254.00 ms | -101.64 ms | 🟢 -35.41% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:repeat:edit | 213.98 / 244.27 ms | 148.28 / 241.77 ms | -65.70 ms | 🟢 -30.70% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:repeat:restore | 234.57 / 389.87 ms | 226.09 / 247.14 ms | -8.48 ms | 🟢 -3.61% | 20 | 未执行 | ✅ passed |
| auto-build:50:automatic:first | 984.39 / 1129.02 ms | 942.56 / 1199.90 ms | -41.83 ms | 🟢 -4.25% | 7 | 未执行 | ✅ passed |
| auto-build:50:automatic:repeat | 978.80 / 1034.33 ms | 941.61 / 962.94 ms | -37.18 ms | 🟢 -3.80% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:edit | 516.78 / 558.14 ms | 490.84 / 556.02 ms | -25.94 ms | 🟢 -5.02% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:restore | 228.85 / 246.49 ms | 193.64 / 259.97 ms | -35.20 ms | 🟢 -15.38% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:edit | 216.97 / 236.29 ms | 226.09 / 245.01 ms | 9.13 ms | 4.21% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:restore | 234.54 / 321.90 ms | 120.04 / 232.35 ms | -114.50 ms | 🟢 -48.82% | 20 | 未执行 | ✅ passed |
| auto-build:69:manual:first | 967.01 / 1113.04 ms | 929.04 / 980.35 ms | -37.96 ms | 🟢 -3.93% | 7 | 未执行 | ✅ passed |
| auto-build:69:manual:repeat | 971.37 / 1007.75 ms | 923.32 / 931.68 ms | -48.06 ms | 🟢 -4.95% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:edit | 526.42 / 591.76 ms | 463.46 / 508.81 ms | -62.97 ms | 🟢 -11.96% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:restore | 288.47 / 305.68 ms | 237.83 / 276.69 ms | -50.65 ms | 🟢 -17.56% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:edit | 223.56 / 234.86 ms | 183.52 / 246.01 ms | -40.04 ms | 🟢 -17.91% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:restore | 232.49 / 340.78 ms | 154.01 / 261.07 ms | -78.48 ms | 🟢 -33.76% | 20 | 未执行 | ✅ passed |
| auto-build:69:automatic:first | 983.11 / 1112.90 ms | 942.51 / 966.40 ms | -40.60 ms | 🟢 -4.13% | 7 | 未执行 | ✅ passed |
| auto-build:69:automatic:repeat | 970.16 / 1048.08 ms | 929.59 / 1000.34 ms | -40.57 ms | 🟢 -4.18% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:edit | 569.61 / 657.07 ms | 519.00 / 557.20 ms | -50.62 ms | 🟢 -8.89% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:restore | 223.16 / 243.58 ms | 183.85 / 209.96 ms | -39.31 ms | 🟢 -17.61% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:edit | 184.78 / 235.83 ms | 227.09 / 244.60 ms | 42.31 ms | 🔴 22.90% | 20 | 🔴 1.62% | 🔴 unstable |
| auto-hmr:69:automatic:repeat:restore | 195.84 / 297.18 ms | 116.82 / 235.76 ms | -79.01 ms | 🟢 -40.35% | 20 | 未执行 | ✅ passed |
