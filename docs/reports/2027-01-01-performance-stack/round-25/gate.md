# 分场景门禁

单位为毫秒。每行按同场景两侧中位数判断，变化大于 5% 时追加一次等量确认。

| 场景 | 基线 P50 / P95 | 当前 P50 / P95 | P50 增量 | 变化 | 样本对 | 复核变化 | 结论 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| build:weapp-vite-tailwindcss-tdesign-template:first | 4241.25 / 5012.13 ms | 3263.41 / 3645.43 ms | -977.84 ms | 🟢 -23.06% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-tailwindcss-tdesign-template:repeat | 4200.80 / 4274.96 ms | 3188.50 / 3286.49 ms | -1012.29 ms | 🟢 -24.10% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 327.19 / 366.44 ms | 262.74 / 309.64 ms | -64.45 ms | 🟢 -19.70% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 296.86 / 317.33 ms | 315.47 / 324.02 ms | 18.60 ms | 🔴 6.27% | 20 | 🔴 7.86% | 🔴 regression |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 271.49 / 417.26 ms | 267.93 / 291.79 ms | -3.56 ms | 🟢 -1.31% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 321.05 / 328.38 ms | 191.00 / 269.65 ms | -130.05 ms | 🟢 -40.51% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 402.68 / 431.07 ms | 279.79 / 303.46 ms | -122.89 ms | 🟢 -30.52% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 348.85 / 368.87 ms | 241.30 / 316.03 ms | -107.55 ms | 🟢 -30.83% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 312.46 / 410.76 ms | 293.16 / 305.02 ms | -19.29 ms | 🟢 -6.17% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 357.38 / 364.27 ms | 225.97 / 335.02 ms | -131.41 ms | 🟢 -36.77% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 315.46 / 411.80 ms | 294.53 / 315.26 ms | -20.93 ms | 🟢 -6.64% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 345.57 / 366.92 ms | 218.40 / 346.23 ms | -127.17 ms | 🟢 -36.80% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 327.91 / 413.84 ms | 297.33 / 324.64 ms | -30.57 ms | 🟢 -9.32% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 350.63 / 410.28 ms | 217.67 / 297.12 ms | -132.96 ms | 🟢 -37.92% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 270.94 / 378.94 ms | 252.15 / 274.40 ms | -18.79 ms | 🟢 -6.94% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 316.38 / 328.12 ms | 187.46 / 268.09 ms | -128.93 ms | 🟢 -40.75% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 272.96 / 371.53 ms | 278.79 / 296.56 ms | 5.83 ms | 2.13% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 316.16 / 327.80 ms | 187.48 / 292.93 ms | -128.68 ms | 🟢 -40.70% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 783.13 / 828.74 ms | 731.76 / 772.91 ms | -51.37 ms | 🟢 -6.56% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 408.11 / 434.64 ms | 329.79 / 356.21 ms | -78.32 ms | 🟢 -19.19% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 351.10 / 381.48 ms | 270.71 / 327.39 ms | -80.39 ms | 🟢 -22.90% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 272.18 / 375.55 ms | 190.43 / 221.59 ms | -81.75 ms | 🟢 -30.04% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 397.23 / 420.77 ms | 277.12 / 320.84 ms | -120.11 ms | 🟢 -30.24% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 345.55 / 357.89 ms | 227.24 / 302.08 ms | -118.32 ms | 🟢 -34.24% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 307.87 / 421.30 ms | 294.75 / 339.29 ms | -13.12 ms | 🟢 -4.26% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 343.30 / 353.72 ms | 230.46 / 302.70 ms | -112.83 ms | 🟢 -32.87% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 402.80 / 421.30 ms | 292.63 / 323.38 ms | -110.17 ms | 🟢 -27.35% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 314.15 / 350.11 ms | 229.74 / 352.14 ms | -84.41 ms | 🟢 -26.87% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 381.61 / 435.88 ms | 298.09 / 310.98 ms | -83.52 ms | 🟢 -21.89% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 347.94 / 406.68 ms | 238.31 / 310.95 ms | -109.63 ms | 🟢 -31.51% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 378.04 / 387.54 ms | 249.54 / 264.16 ms | -128.51 ms | 🟢 -33.99% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 300.32 / 321.54 ms | 186.22 / 243.04 ms | -114.10 ms | 🟢 -37.99% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 357.17 / 380.18 ms | 272.44 / 277.09 ms | -84.73 ms | 🟢 -23.72% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 299.23 / 315.29 ms | 185.44 / 191.78 ms | -113.79 ms | 🟢 -38.03% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-template:first | 1159.51 / 1206.03 ms | 1120.58 / 1215.03 ms | -38.93 ms | 🟢 -3.36% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-template:repeat | 1153.25 / 1192.44 ms | 1100.59 / 1130.96 ms | -52.66 ms | 🟢 -4.57% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:edit | 264.93 / 323.28 ms | 206.12 / 273.99 ms | -58.81 ms | 🟢 -22.20% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:restore | 216.35 / 242.02 ms | 213.44 / 217.53 ms | -2.91 ms | 🟢 -1.35% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:edit | 292.49 / 304.79 ms | 175.16 / 185.14 ms | -117.33 ms | 🟢 -40.11% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:restore | 213.74 / 232.67 ms | 213.67 / 219.00 ms | -0.07 ms | 🟢 -0.03% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:edit | 270.78 / 301.03 ms | 244.86 / 281.75 ms | -25.92 ms | 🟢 -9.57% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:restore | 211.96 / 225.12 ms | 217.13 / 236.33 ms | 5.17 ms | 2.44% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:edit | 301.81 / 315.54 ms | 178.85 / 270.81 ms | -122.96 ms | 🟢 -40.74% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:restore | 215.80 / 219.73 ms | 211.76 / 217.78 ms | -4.03 ms | 🟢 -1.87% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:edit | 308.39 / 319.72 ms | 185.30 / 272.91 ms | -123.09 ms | 🟢 -39.91% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:restore | 213.14 / 217.09 ms | 213.92 / 217.72 ms | 0.78 ms | 0.36% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:edit | 292.58 / 303.87 ms | 183.02 / 196.34 ms | -109.56 ms | 🟢 -37.45% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:restore | 213.15 / 302.98 ms | 211.61 / 218.43 ms | -1.54 ms | 🟢 -0.72% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:edit | 297.23 / 305.53 ms | 175.51 / 182.86 ms | -121.72 ms | 🟢 -40.95% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:restore | 214.47 / 225.36 ms | 214.10 / 219.66 ms | -0.37 ms | 🟢 -0.17% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:edit | 297.91 / 311.81 ms | 178.93 / 221.54 ms | -118.99 ms | 🟢 -39.94% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:restore | 214.91 / 252.00 ms | 211.32 / 218.03 ms | -3.59 ms | 🟢 -1.67% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:edit | 349.64 / 427.33 ms | 291.10 / 324.77 ms | -58.54 ms | 🟢 -16.74% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:restore | 338.46 / 394.54 ms | 297.29 / 332.22 ms | -41.17 ms | 🟢 -12.16% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:edit | 261.47 / 325.45 ms | 252.01 / 284.99 ms | -9.45 ms | 🟢 -3.61% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:restore | 294.36 / 324.02 ms | 210.67 / 249.12 ms | -83.69 ms | 🟢 -28.43% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:edit | 281.63 / 301.01 ms | 223.72 / 282.72 ms | -57.91 ms | 🟢 -20.56% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:restore | 211.85 / 221.08 ms | 227.17 / 236.98 ms | 15.33 ms | 🔴 7.24% | 20 | 🔴 4.42% | 🔴 unstable |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:edit | 300.68 / 318.01 ms | 166.56 / 279.57 ms | -134.11 ms | 🟢 -44.60% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:restore | 210.33 / 228.47 ms | 208.89 / 217.82 ms | -1.44 ms | 🟢 -0.68% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:edit | 301.53 / 316.60 ms | 184.59 / 272.13 ms | -116.94 ms | 🟢 -38.78% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:restore | 213.36 / 218.49 ms | 211.34 / 216.76 ms | -2.02 ms | 🟢 -0.94% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:edit | 299.56 / 312.88 ms | 164.61 / 244.82 ms | -134.95 ms | 🟢 -45.05% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:restore | 212.45 / 216.76 ms | 215.44 / 244.23 ms | 2.98 ms | 1.41% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:edit | 296.25 / 313.84 ms | 178.85 / 274.25 ms | -117.40 ms | 🟢 -39.63% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:restore | 210.58 / 216.78 ms | 213.60 / 234.62 ms | 3.02 ms | 1.44% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:edit | 299.89 / 318.52 ms | 179.49 / 200.03 ms | -120.40 ms | 🟢 -40.15% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:restore | 208.03 / 217.82 ms | 207.20 / 217.06 ms | -0.83 ms | 🟢 -0.40% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:first | 1166.41 / 1228.83 ms | 1151.92 / 1179.53 ms | -14.49 ms | 🟢 -1.24% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:repeat | 1157.70 / 1169.71 ms | 1139.58 / 1163.00 ms | -18.12 ms | 🟢 -1.57% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:edit | 280.57 / 333.40 ms | 248.50 / 282.98 ms | -32.08 ms | 🟢 -11.43% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:restore | 215.63 / 308.32 ms | 199.23 / 270.85 ms | -16.40 ms | 🟢 -7.60% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:edit | 290.59 / 309.64 ms | 186.97 / 286.68 ms | -103.63 ms | 🟢 -35.66% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:restore | 213.21 / 305.04 ms | 203.34 / 213.52 ms | -9.87 ms | 🟢 -4.63% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:edit | 291.25 / 303.00 ms | 184.43 / 277.78 ms | -106.82 ms | 🟢 -36.68% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:restore | 208.40 / 304.02 ms | 212.33 / 216.92 ms | 3.93 ms | 1.89% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:edit | 295.36 / 305.56 ms | 183.56 / 275.41 ms | -111.81 ms | 🟢 -37.85% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:restore | 208.35 / 218.23 ms | 210.80 / 217.61 ms | 2.45 ms | 1.18% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:edit | 297.12 / 305.99 ms | 174.68 / 186.38 ms | -122.45 ms | 🟢 -41.21% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:restore | 210.84 / 216.79 ms | 212.64 / 218.01 ms | 1.80 ms | 0.85% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:edit | 296.74 / 311.01 ms | 179.59 / 227.69 ms | -117.16 ms | 🟢 -39.48% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:restore | 207.85 / 215.87 ms | 208.31 / 215.16 ms | 0.45 ms | 0.22% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:edit | 297.58 / 308.14 ms | 179.49 / 249.08 ms | -118.09 ms | 🟢 -39.68% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:restore | 209.60 / 216.07 ms | 214.90 / 218.45 ms | 5.29 ms | 2.53% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:edit | 298.38 / 316.43 ms | 179.06 / 264.30 ms | -119.31 ms | 🟢 -39.99% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:restore | 211.35 / 215.14 ms | 213.78 / 234.11 ms | 2.43 ms | 1.15% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:edit | 602.98 / 663.10 ms | 584.72 / 650.73 ms | -18.26 ms | 🟢 -3.03% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:restore | 603.82 / 622.85 ms | 484.68 / 587.58 ms | -119.14 ms | 🟢 -19.73% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:edit | 617.87 / 647.37 ms | 557.15 / 593.94 ms | -60.73 ms | 🟢 -9.83% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:restore | 519.92 / 614.40 ms | 504.01 / 526.55 ms | -15.91 ms | 🟢 -3.06% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:edit | 905.38 / 964.87 ms | 636.67 / 745.17 ms | -268.70 ms | 🟢 -29.68% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:restore | 337.63 / 382.13 ms | 286.05 / 330.67 ms | -51.58 ms | 🟢 -15.28% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:edit | 250.30 / 299.08 ms | 248.88 / 274.67 ms | -1.42 ms | 🟢 -0.57% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:restore | 223.97 / 347.83 ms | 192.27 / 213.66 ms | -31.69 ms | 🟢 -14.15% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:edit | 294.17 / 314.45 ms | 185.92 / 273.94 ms | -108.25 ms | 🟢 -36.80% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:restore | 208.15 / 302.92 ms | 190.29 / 213.41 ms | -17.86 ms | 🟢 -8.58% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:edit | 297.82 / 309.83 ms | 183.22 / 193.21 ms | -114.60 ms | 🟢 -38.48% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:restore | 205.93 / 212.77 ms | 204.66 / 213.17 ms | -1.27 ms | 🟢 -0.62% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:edit | 295.90 / 313.60 ms | 179.69 / 243.81 ms | -116.21 ms | 🟢 -39.27% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:restore | 210.69 / 219.40 ms | 212.99 / 217.01 ms | 2.30 ms | 1.09% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:edit | 296.93 / 304.26 ms | 179.55 / 189.87 ms | -117.38 ms | 🟢 -39.53% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:restore | 209.32 / 291.88 ms | 210.31 / 215.57 ms | 0.98 ms | 0.47% | 20 | 未执行 | ✅ passed |
| auto-build:1:manual:first | 933.46 / 1117.24 ms | 877.37 / 1182.81 ms | -56.09 ms | 🟢 -6.01% | 7 | 未执行 | ✅ passed |
| auto-build:1:manual:repeat | 907.97 / 912.45 ms | 873.77 / 900.81 ms | -34.20 ms | 🟢 -3.77% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:edit | 402.17 / 456.70 ms | 380.17 / 410.93 ms | -22.00 ms | 🟢 -5.47% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:restore | 209.62 / 268.55 ms | 154.11 / 165.56 ms | -55.52 ms | 🟢 -26.48% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:edit | 240.62 / 261.22 ms | 115.75 / 223.95 ms | -124.87 ms | 🟢 -51.90% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:restore | 255.67 / 281.45 ms | 116.61 / 172.76 ms | -139.07 ms | 🟢 -54.39% | 20 | 未执行 | ✅ passed |
| auto-build:1:automatic:first | 936.27 / 960.81 ms | 894.29 / 959.34 ms | -41.98 ms | 🟢 -4.48% | 7 | 未执行 | ✅ passed |
| auto-build:1:automatic:repeat | 926.63 / 949.03 ms | 878.08 / 912.69 ms | -48.55 ms | 🟢 -5.24% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:edit | 381.00 / 419.28 ms | 333.22 / 377.72 ms | -47.78 ms | 🟢 -12.54% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:restore | 273.04 / 298.37 ms | 161.08 / 184.22 ms | -111.96 ms | 🟢 -41.01% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:edit | 202.78 / 262.58 ms | 107.09 / 226.10 ms | -95.69 ms | 🟢 -47.19% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:restore | 261.73 / 275.00 ms | 115.74 / 175.34 ms | -145.99 ms | 🟢 -55.78% | 20 | 未执行 | ✅ passed |
| auto-build:20:manual:first | 923.58 / 969.27 ms | 887.58 / 977.48 ms | -36.00 ms | 🟢 -3.90% | 7 | 未执行 | ✅ passed |
| auto-build:20:manual:repeat | 926.58 / 1050.66 ms | 878.63 / 884.47 ms | -47.95 ms | 🟢 -5.17% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:edit | 472.36 / 493.08 ms | 337.78 / 434.25 ms | -134.58 ms | 🟢 -28.49% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:restore | 284.86 / 300.05 ms | 171.51 / 188.13 ms | -113.35 ms | 🟢 -39.79% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:edit | 189.61 / 234.14 ms | 118.34 / 234.53 ms | -71.28 ms | 🟢 -37.59% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:restore | 207.85 / 301.98 ms | 114.07 / 130.19 ms | -93.79 ms | 🟢 -45.12% | 20 | 未执行 | ✅ passed |
| auto-build:20:automatic:first | 930.08 / 961.43 ms | 894.28 / 992.09 ms | -35.80 ms | 🟢 -3.85% | 7 | 未执行 | ✅ passed |
| auto-build:20:automatic:repeat | 923.62 / 1016.56 ms | 888.34 / 914.76 ms | -35.28 ms | 🟢 -3.82% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:edit | 467.04 / 550.19 ms | 380.81 / 463.61 ms | -86.23 ms | 🟢 -18.46% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:restore | 226.92 / 252.42 ms | 205.67 / 222.45 ms | -21.24 ms | 🟢 -9.36% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:edit | 238.01 / 272.52 ms | 116.11 / 233.68 ms | -121.90 ms | 🟢 -51.22% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:restore | 254.75 / 290.75 ms | 106.90 / 222.62 ms | -147.85 ms | 🟢 -58.04% | 20 | 未执行 | ✅ passed |
| auto-build:50:manual:first | 923.97 / 931.87 ms | 893.07 / 940.01 ms | -30.89 ms | 🟢 -3.34% | 7 | 未执行 | ✅ passed |
| auto-build:50:manual:repeat | 922.72 / 939.27 ms | 884.58 / 887.40 ms | -38.14 ms | 🟢 -4.13% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:edit | 477.47 / 541.48 ms | 452.78 / 472.56 ms | -24.69 ms | 🟢 -5.17% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:restore | 285.57 / 385.92 ms | 170.47 / 191.45 ms | -115.10 ms | 🟢 -40.31% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:repeat:edit | 215.42 / 226.47 ms | 233.37 / 246.41 ms | 17.95 ms | 🔴 8.33% | 20 | 🔴 9.13% | 🔴 regression |
| auto-hmr:50:manual:repeat:restore | 279.09 / 343.66 ms | 208.70 / 242.50 ms | -70.39 ms | 🟢 -25.22% | 20 | 未执行 | ✅ passed |
| auto-build:50:automatic:first | 937.30 / 948.40 ms | 907.26 / 932.75 ms | -30.05 ms | 🟢 -3.21% | 7 | 未执行 | ✅ passed |
| auto-build:50:automatic:repeat | 937.01 / 972.25 ms | 899.28 / 966.28 ms | -37.73 ms | 🟢 -4.03% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:edit | 560.67 / 641.74 ms | 467.05 / 497.79 ms | -93.62 ms | 🟢 -16.70% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:restore | 227.00 / 237.87 ms | 197.92 / 211.99 ms | -29.09 ms | 🟢 -12.81% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:edit | 224.99 / 236.26 ms | 116.63 / 230.66 ms | -108.36 ms | 🟢 -48.16% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:restore | 235.92 / 301.69 ms | 116.18 / 242.26 ms | -119.75 ms | 🟢 -50.76% | 20 | 未执行 | ✅ passed |
| auto-build:69:manual:first | 934.53 / 958.03 ms | 891.24 / 904.94 ms | -43.29 ms | 🟢 -4.63% | 7 | 未执行 | ✅ passed |
| auto-build:69:manual:repeat | 923.91 / 974.73 ms | 888.28 / 965.12 ms | -35.63 ms | 🟢 -3.86% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:edit | 542.16 / 553.53 ms | 422.68 / 511.52 ms | -119.48 ms | 🟢 -22.04% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:restore | 291.48 / 306.66 ms | 195.43 / 244.40 ms | -96.05 ms | 🟢 -32.95% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:edit | 210.34 / 235.34 ms | 182.77 / 245.58 ms | -27.58 ms | 🟢 -13.11% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:restore | 237.83 / 337.77 ms | 183.21 / 243.78 ms | -54.61 ms | 🟢 -22.96% | 20 | 未执行 | ✅ passed |
| auto-build:69:automatic:first | 943.08 / 969.18 ms | 911.42 / 974.12 ms | -31.66 ms | 🟢 -3.36% | 7 | 未执行 | ✅ passed |
| auto-build:69:automatic:repeat | 938.78 / 1021.42 ms | 898.02 / 929.12 ms | -40.76 ms | 🟢 -4.34% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:edit | 514.81 / 568.22 ms | 534.99 / 560.63 ms | 20.18 ms | 3.92% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:restore | 224.50 / 244.04 ms | 199.34 / 223.00 ms | -25.16 ms | 🟢 -11.21% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:edit | 224.55 / 238.17 ms | 122.82 / 233.04 ms | -101.73 ms | 🟢 -45.31% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:restore | 228.03 / 296.52 ms | 114.17 / 223.52 ms | -113.86 ms | 🟢 -49.93% | 20 | 未执行 | ✅ passed |
