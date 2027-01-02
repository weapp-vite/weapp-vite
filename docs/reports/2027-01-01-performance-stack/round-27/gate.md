# 分场景门禁

单位为毫秒。每行按同场景两侧中位数判断，变化大于 5% 时追加一次等量确认。

| 场景 | 基线 P50 / P95 | 当前 P50 / P95 | P50 增量 | 变化 | 样本对 | 复核变化 | 结论 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| build:weapp-vite-tailwindcss-tdesign-template:first | 4270.13 / 4980.78 ms | 3270.68 / 3652.14 ms | -999.45 ms | 🟢 -23.41% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-tailwindcss-tdesign-template:repeat | 4222.84 / 4348.82 ms | 3214.48 / 3507.36 ms | -1008.36 ms | 🟢 -23.88% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 336.94 / 377.52 ms | 239.18 / 310.69 ms | -97.76 ms | 🟢 -29.02% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 299.65 / 326.67 ms | 317.64 / 323.73 ms | 17.99 ms | 🔴 6.00% | 20 | 🔴 7.63% | 🔴 regression |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 271.76 / 380.57 ms | 265.96 / 274.08 ms | -5.80 ms | 🟢 -2.13% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 323.39 / 350.57 ms | 190.11 / 212.03 ms | -133.29 ms | 🟢 -41.22% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 407.30 / 433.23 ms | 279.13 / 295.66 ms | -128.17 ms | 🟢 -31.47% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 354.47 / 375.11 ms | 229.86 / 313.07 ms | -124.62 ms | 🟢 -35.16% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 312.53 / 397.50 ms | 295.67 / 341.48 ms | -16.86 ms | 🟢 -5.40% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 361.00 / 402.94 ms | 288.77 / 307.53 ms | -72.23 ms | 🟢 -20.01% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 315.90 / 353.99 ms | 298.02 / 321.89 ms | -17.88 ms | 🟢 -5.66% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 352.16 / 370.69 ms | 262.82 / 354.01 ms | -89.34 ms | 🟢 -25.37% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 326.88 / 427.26 ms | 291.50 / 312.62 ms | -35.38 ms | 🟢 -10.82% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 331.43 / 376.99 ms | 230.94 / 310.73 ms | -100.49 ms | 🟢 -30.32% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 271.56 / 385.46 ms | 251.95 / 271.58 ms | -19.61 ms | 🟢 -7.22% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 320.66 / 326.48 ms | 187.87 / 214.68 ms | -132.78 ms | 🟢 -41.41% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 287.35 / 379.26 ms | 275.69 / 352.94 ms | -11.66 ms | 🟢 -4.06% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 319.50 / 327.64 ms | 189.69 / 205.16 ms | -129.80 ms | 🟢 -40.63% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 779.19 / 844.31 ms | 699.63 / 738.54 ms | -79.57 ms | 🟢 -10.21% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 353.49 / 434.63 ms | 316.98 / 377.12 ms | -36.51 ms | 🟢 -10.33% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 349.00 / 367.00 ms | 268.25 / 346.60 ms | -80.75 ms | 🟢 -23.14% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 282.69 / 308.37 ms | 190.11 / 242.58 ms | -92.58 ms | 🟢 -32.75% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 385.52 / 403.06 ms | 278.89 / 288.22 ms | -106.62 ms | 🟢 -27.66% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 348.34 / 357.51 ms | 283.57 / 307.51 ms | -64.77 ms | 🟢 -18.59% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 390.38 / 420.43 ms | 294.46 / 308.20 ms | -95.92 ms | 🟢 -24.57% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 345.24 / 349.27 ms | 224.40 / 294.53 ms | -120.84 ms | 🟢 -35.00% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 403.74 / 412.22 ms | 298.16 / 316.92 ms | -105.58 ms | 🟢 -26.15% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 345.17 / 352.82 ms | 251.79 / 347.67 ms | -93.38 ms | 🟢 -27.05% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 378.37 / 430.01 ms | 296.26 / 300.95 ms | -82.11 ms | 🟢 -21.70% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 344.38 / 356.19 ms | 217.57 / 296.96 ms | -126.80 ms | 🟢 -36.82% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 379.26 / 387.41 ms | 248.74 / 296.96 ms | -130.52 ms | 🟢 -34.41% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 299.11 / 358.85 ms | 186.74 / 191.48 ms | -112.37 ms | 🟢 -37.57% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 326.85 / 383.69 ms | 269.84 / 274.59 ms | -57.00 ms | 🟢 -17.44% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 299.85 / 314.57 ms | 184.90 / 191.61 ms | -114.95 ms | 🟢 -38.33% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-template:first | 1158.39 / 1286.46 ms | 1118.47 / 1201.32 ms | -39.92 ms | 🟢 -3.45% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-template:repeat | 1148.45 / 1162.75 ms | 1119.19 / 1159.07 ms | -29.26 ms | 🟢 -2.55% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:edit | 270.00 / 300.45 ms | 187.12 / 270.60 ms | -82.88 ms | 🟢 -30.69% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:restore | 218.23 / 241.94 ms | 213.92 / 241.03 ms | -4.30 ms | 🟢 -1.97% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:edit | 291.71 / 305.83 ms | 181.95 / 273.36 ms | -109.76 ms | 🟢 -37.63% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:restore | 215.21 / 253.75 ms | 212.60 / 231.50 ms | -2.62 ms | 🟢 -1.22% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:edit | 285.05 / 302.25 ms | 260.40 / 276.31 ms | -24.64 ms | 🟢 -8.64% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:restore | 208.92 / 228.87 ms | 214.91 / 227.30 ms | 6.00 ms | 2.87% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:edit | 301.09 / 314.40 ms | 179.20 / 273.87 ms | -121.89 ms | 🟢 -40.48% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:restore | 214.09 / 219.36 ms | 215.37 / 220.93 ms | 1.28 ms | 0.60% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:edit | 301.17 / 322.59 ms | 187.75 / 273.73 ms | -113.42 ms | 🟢 -37.66% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:restore | 212.51 / 271.24 ms | 214.62 / 218.57 ms | 2.11 ms | 0.99% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:edit | 298.76 / 310.18 ms | 169.53 / 209.84 ms | -129.23 ms | 🟢 -43.25% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:restore | 215.52 / 247.02 ms | 211.97 / 217.69 ms | -3.55 ms | 🟢 -1.65% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:edit | 301.39 / 314.04 ms | 179.33 / 275.34 ms | -122.06 ms | 🟢 -40.50% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:restore | 211.88 / 220.20 ms | 212.00 / 217.25 ms | 0.12 ms | 0.06% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:edit | 297.77 / 312.68 ms | 181.14 / 190.39 ms | -116.62 ms | 🟢 -39.17% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:restore | 208.63 / 217.48 ms | 214.11 / 268.84 ms | 5.48 ms | 2.63% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:edit | 323.04 / 354.79 ms | 292.43 / 383.87 ms | -30.61 ms | 🟢 -9.48% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:restore | 314.57 / 363.63 ms | 255.14 / 329.60 ms | -59.43 ms | 🟢 -18.89% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:edit | 264.26 / 290.25 ms | 265.96 / 274.00 ms | 1.71 ms | 0.65% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:restore | 210.66 / 333.69 ms | 205.87 / 215.48 ms | -4.79 ms | 🟢 -2.27% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:edit | 276.50 / 304.45 ms | 194.88 / 287.59 ms | -81.62 ms | 🟢 -29.52% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:restore | 210.31 / 228.26 ms | 226.92 / 237.84 ms | 16.61 ms | 🔴 7.90% | 20 | 🔴 5.86% | 🔴 regression |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:edit | 292.44 / 305.97 ms | 166.31 / 273.92 ms | -126.13 ms | 🟢 -43.13% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:restore | 210.15 / 221.17 ms | 215.48 / 226.91 ms | 5.33 ms | 2.53% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:edit | 297.89 / 313.00 ms | 186.50 / 262.78 ms | -111.39 ms | 🟢 -37.39% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:restore | 206.95 / 216.45 ms | 213.74 / 218.80 ms | 6.79 ms | 3.28% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:edit | 298.02 / 320.53 ms | 170.42 / 189.34 ms | -127.60 ms | 🟢 -42.82% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:restore | 211.59 / 235.56 ms | 212.48 / 229.51 ms | 0.89 ms | 0.42% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:edit | 293.38 / 325.47 ms | 178.68 / 281.75 ms | -114.70 ms | 🟢 -39.10% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:restore | 214.42 / 283.94 ms | 214.06 / 301.16 ms | -0.36 ms | 🟢 -0.17% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:edit | 299.24 / 311.77 ms | 181.88 / 277.81 ms | -117.36 ms | 🟢 -39.22% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:restore | 211.21 / 216.86 ms | 213.10 / 217.26 ms | 1.89 ms | 0.90% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:first | 1167.31 / 1286.56 ms | 1169.71 / 1280.93 ms | 2.40 ms | 0.21% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:repeat | 1163.56 / 1176.91 ms | 1161.47 / 1310.40 ms | -2.09 ms | 🟢 -0.18% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:edit | 269.18 / 320.95 ms | 248.11 / 274.06 ms | -21.08 ms | 🟢 -7.83% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:restore | 212.58 / 301.26 ms | 197.66 / 207.70 ms | -14.92 ms | 🟢 -7.02% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:edit | 290.33 / 300.65 ms | 184.31 / 284.76 ms | -106.03 ms | 🟢 -36.52% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:restore | 215.59 / 239.34 ms | 202.00 / 218.29 ms | -13.60 ms | 🟢 -6.31% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:edit | 295.01 / 307.88 ms | 164.21 / 274.99 ms | -130.79 ms | 🟢 -44.34% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:restore | 210.15 / 216.61 ms | 215.90 / 250.38 ms | 5.75 ms | 2.74% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:edit | 298.96 / 314.75 ms | 186.44 / 242.36 ms | -112.52 ms | 🟢 -37.64% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:restore | 212.81 / 216.90 ms | 210.86 / 272.64 ms | -1.95 ms | 🟢 -0.92% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:edit | 292.93 / 314.66 ms | 180.43 / 217.35 ms | -112.50 ms | 🟢 -38.41% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:restore | 211.92 / 216.43 ms | 211.19 / 293.83 ms | -0.73 ms | 🟢 -0.34% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:edit | 299.62 / 304.27 ms | 180.12 / 215.80 ms | -119.50 ms | 🟢 -39.88% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:restore | 208.17 / 213.48 ms | 207.33 / 216.80 ms | -0.85 ms | 🟢 -0.41% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:edit | 294.67 / 304.74 ms | 177.31 / 188.90 ms | -117.36 ms | 🟢 -39.83% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:restore | 211.11 / 215.70 ms | 213.86 / 263.66 ms | 2.75 ms | 1.30% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:edit | 298.27 / 308.93 ms | 181.87 / 268.18 ms | -116.40 ms | 🟢 -39.02% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:restore | 210.80 / 214.86 ms | 210.77 / 216.60 ms | -0.03 ms | 🟢 -0.01% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:edit | 631.05 / 710.53 ms | 575.19 / 643.02 ms | -55.86 ms | 🟢 -8.85% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:restore | 604.50 / 635.11 ms | 486.60 / 585.00 ms | -117.89 ms | 🟢 -19.50% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:edit | 608.47 / 645.02 ms | 548.07 / 595.42 ms | -60.40 ms | 🟢 -9.93% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:restore | 514.57 / 615.34 ms | 488.77 / 531.93 ms | -25.81 ms | 🟢 -5.02% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:edit | 900.94 / 933.78 ms | 649.38 / 763.25 ms | -251.56 ms | 🟢 -27.92% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:restore | 313.03 / 383.18 ms | 270.29 / 326.31 ms | -42.74 ms | 🟢 -13.66% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:edit | 251.60 / 272.36 ms | 255.77 / 278.70 ms | 4.17 ms | 1.66% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:restore | 216.19 / 346.35 ms | 196.80 / 220.64 ms | -19.40 ms | 🟢 -8.97% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:edit | 296.18 / 310.55 ms | 184.25 / 272.13 ms | -111.92 ms | 🟢 -37.79% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:restore | 206.47 / 302.07 ms | 190.21 / 209.71 ms | -16.25 ms | 🟢 -7.87% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:edit | 298.32 / 331.97 ms | 178.67 / 241.17 ms | -119.65 ms | 🟢 -40.11% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:restore | 209.71 / 215.76 ms | 205.37 / 212.21 ms | -4.34 ms | 🟢 -2.07% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:edit | 294.64 / 300.40 ms | 181.68 / 189.07 ms | -112.96 ms | 🟢 -38.34% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:restore | 211.91 / 216.13 ms | 207.84 / 213.98 ms | -4.06 ms | 🟢 -1.92% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:edit | 294.26 / 382.11 ms | 176.67 / 238.05 ms | -117.59 ms | 🟢 -39.96% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:restore | 210.00 / 313.80 ms | 212.46 / 330.90 ms | 2.46 ms | 1.17% | 20 | 未执行 | ✅ passed |
| auto-build:1:manual:first | 1216.31 / 1304.48 ms | 1089.58 / 1202.66 ms | -126.73 ms | 🟢 -10.42% | 7 | 未执行 | ✅ passed |
| auto-build:1:manual:repeat | 921.49 / 962.92 ms | 871.17 / 903.57 ms | -50.32 ms | 🟢 -5.46% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:edit | 391.72 / 444.62 ms | 377.04 / 406.56 ms | -14.68 ms | 🟢 -3.75% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:restore | 214.82 / 282.74 ms | 154.44 / 174.83 ms | -60.37 ms | 🟢 -28.10% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:edit | 225.23 / 272.59 ms | 106.91 / 117.64 ms | -118.32 ms | 🟢 -52.53% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:restore | 252.76 / 272.47 ms | 115.32 / 164.76 ms | -137.44 ms | 🟢 -54.38% | 20 | 未执行 | ✅ passed |
| auto-build:1:automatic:first | 936.92 / 967.18 ms | 891.38 / 962.97 ms | -45.54 ms | 🟢 -4.86% | 7 | 未执行 | ✅ passed |
| auto-build:1:automatic:repeat | 933.52 / 951.06 ms | 911.80 / 958.26 ms | -21.73 ms | 🟢 -2.33% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:edit | 388.89 / 455.23 ms | 330.10 / 382.03 ms | -58.79 ms | 🟢 -15.12% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:restore | 259.20 / 284.13 ms | 160.03 / 195.52 ms | -99.18 ms | 🟢 -38.26% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:edit | 225.52 / 272.78 ms | 115.22 / 132.81 ms | -110.31 ms | 🟢 -48.91% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:restore | 247.64 / 294.52 ms | 115.21 / 172.94 ms | -132.43 ms | 🟢 -53.48% | 20 | 未执行 | ✅ passed |
| auto-build:20:manual:first | 931.13 / 984.90 ms | 891.17 / 963.87 ms | -39.97 ms | 🟢 -4.29% | 7 | 未执行 | ✅ passed |
| auto-build:20:manual:repeat | 929.14 / 950.61 ms | 879.06 / 989.80 ms | -50.08 ms | 🟢 -5.39% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:edit | 462.98 / 501.80 ms | 378.09 / 421.57 ms | -84.88 ms | 🟢 -18.33% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:restore | 283.98 / 301.31 ms | 172.31 / 182.22 ms | -111.68 ms | 🟢 -39.32% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:edit | 218.02 / 231.74 ms | 107.28 / 224.50 ms | -110.74 ms | 🟢 -50.79% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:restore | 256.64 / 318.41 ms | 116.98 / 129.88 ms | -139.66 ms | 🟢 -54.42% | 20 | 未执行 | ✅ passed |
| auto-build:20:automatic:first | 937.04 / 1028.36 ms | 896.65 / 934.08 ms | -40.38 ms | 🟢 -4.31% | 7 | 未执行 | ✅ passed |
| auto-build:20:automatic:repeat | 928.01 / 939.46 ms | 899.99 / 909.22 ms | -28.02 ms | 🟢 -3.02% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:edit | 460.22 / 530.45 ms | 386.95 / 470.79 ms | -73.27 ms | 🟢 -15.92% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:restore | 232.66 / 255.35 ms | 206.72 / 231.10 ms | -25.94 ms | 🟢 -11.15% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:edit | 235.74 / 264.64 ms | 116.96 / 228.66 ms | -118.78 ms | 🟢 -50.39% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:restore | 255.31 / 286.40 ms | 114.88 / 185.71 ms | -140.43 ms | 🟢 -55.00% | 20 | 未执行 | ✅ passed |
| auto-build:50:manual:first | 934.68 / 1025.14 ms | 892.05 / 897.30 ms | -42.63 ms | 🟢 -4.56% | 7 | 未执行 | ✅ passed |
| auto-build:50:manual:repeat | 919.61 / 924.51 ms | 895.93 / 937.65 ms | -23.68 ms | 🟢 -2.58% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:edit | 483.24 / 550.21 ms | 383.81 / 478.11 ms | -99.43 ms | 🟢 -20.58% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:restore | 289.15 / 305.49 ms | 186.15 / 194.94 ms | -103.00 ms | 🟢 -35.62% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:repeat:edit | 212.98 / 227.06 ms | 232.70 / 249.21 ms | 19.72 ms | 🔴 9.26% | 20 | 🔴 0.15% | 🔴 unstable |
| auto-hmr:50:manual:repeat:restore | 228.98 / 330.26 ms | 223.23 / 248.82 ms | -5.76 ms | 🟢 -2.51% | 20 | 未执行 | ✅ passed |
| auto-build:50:automatic:first | 933.39 / 998.92 ms | 906.79 / 933.41 ms | -26.60 ms | 🟢 -2.85% | 7 | 未执行 | ✅ passed |
| auto-build:50:automatic:repeat | 935.56 / 983.10 ms | 892.53 / 969.30 ms | -43.03 ms | 🟢 -4.60% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:edit | 497.34 / 586.18 ms | 491.37 / 531.83 ms | -5.97 ms | 🟢 -1.20% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:restore | 225.19 / 247.10 ms | 196.21 / 211.28 ms | -28.99 ms | 🟢 -12.87% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:edit | 177.74 / 234.68 ms | 117.37 / 234.14 ms | -60.37 ms | 🟢 -33.97% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:restore | 235.76 / 299.87 ms | 114.89 / 221.10 ms | -120.87 ms | 🟢 -51.27% | 20 | 未执行 | ✅ passed |
| auto-build:69:manual:first | 928.07 / 963.42 ms | 897.80 / 972.12 ms | -30.27 ms | 🟢 -3.26% | 7 | 未执行 | ✅ passed |
| auto-build:69:manual:repeat | 918.03 / 965.20 ms | 893.29 / 915.51 ms | -24.74 ms | 🟢 -2.69% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:edit | 488.85 / 553.05 ms | 430.81 / 500.10 ms | -58.04 ms | 🟢 -11.87% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:restore | 290.59 / 317.59 ms | 197.90 / 257.57 ms | -92.69 ms | 🟢 -31.90% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:edit | 224.58 / 238.89 ms | 218.56 / 239.76 ms | -6.03 ms | 🟢 -2.68% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:restore | 198.30 / 306.73 ms | 135.62 / 250.59 ms | -62.68 ms | 🟢 -31.61% | 20 | 未执行 | ✅ passed |
| auto-build:69:automatic:first | 948.95 / 987.04 ms | 939.98 / 984.50 ms | -8.98 ms | 🟢 -0.95% | 7 | 未执行 | ✅ passed |
| auto-build:69:automatic:repeat | 938.55 / 961.05 ms | 905.55 / 945.56 ms | -32.99 ms | 🟢 -3.52% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:edit | 551.32 / 622.34 ms | 523.31 / 559.94 ms | -28.02 ms | 🟢 -5.08% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:restore | 226.18 / 264.04 ms | 199.31 / 219.04 ms | -26.86 ms | 🟢 -11.88% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:edit | 229.58 / 238.61 ms | 229.05 / 237.97 ms | -0.52 ms | 🟢 -0.23% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:restore | 227.90 / 301.92 ms | 114.65 / 121.73 ms | -113.25 ms | 🟢 -49.69% | 20 | 未执行 | ✅ passed |
