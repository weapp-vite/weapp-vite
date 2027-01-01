# 分场景门禁

单位为毫秒。每行按同场景两侧中位数判断，变化大于 5% 时追加一次等量确认。

| 场景 | 基线 P50 / P95 | 当前 P50 / P95 | P50 增量 | 变化 | 样本对 | 复核变化 | 结论 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| build:weapp-vite-tailwindcss-tdesign-template:first | 5071.48 / 5577.77 ms | 3811.18 / 3999.10 ms | -1260.30 ms | 🟢 -24.85% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-tailwindcss-tdesign-template:repeat | 4656.95 / 4950.06 ms | 3415.13 / 3542.19 ms | -1241.82 ms | 🟢 -26.67% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 340.61 / 381.70 ms | 297.46 / 336.82 ms | -43.15 ms | 🟢 -12.67% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 288.22 / 303.85 ms | 300.61 / 341.43 ms | 12.39 ms | 4.30% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 273.67 / 377.42 ms | 268.69 / 291.33 ms | -4.97 ms | 🟢 -1.82% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 317.20 / 348.01 ms | 200.50 / 264.49 ms | -116.70 ms | 🟢 -36.79% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 394.96 / 426.36 ms | 282.89 / 371.96 ms | -112.07 ms | 🟢 -28.38% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 340.07 / 392.54 ms | 310.17 / 332.05 ms | -29.90 ms | 🟢 -8.79% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 315.50 / 412.07 ms | 295.53 / 346.56 ms | -19.96 ms | 🟢 -6.33% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 357.99 / 393.36 ms | 301.29 / 341.90 ms | -56.71 ms | 🟢 -15.84% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 321.96 / 419.27 ms | 292.94 / 329.80 ms | -29.03 ms | 🟢 -9.02% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 317.40 / 369.61 ms | 312.80 / 338.05 ms | -4.60 ms | 🟢 -1.45% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 322.24 / 444.04 ms | 292.40 / 412.11 ms | -29.84 ms | 🟢 -9.26% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 313.27 / 505.50 ms | 306.77 / 323.49 ms | -6.50 ms | 🟢 -2.07% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 267.02 / 376.09 ms | 266.13 / 322.64 ms | -0.90 ms | 🟢 -0.34% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 322.72 / 430.75 ms | 200.92 / 326.46 ms | -121.80 ms | 🟢 -37.74% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 287.22 / 408.84 ms | 267.39 / 295.07 ms | -19.83 ms | 🟢 -6.91% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 314.95 / 336.98 ms | 189.48 / 218.72 ms | -125.47 ms | 🟢 -39.84% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 768.29 / 914.86 ms | 745.78 / 859.87 ms | -22.50 ms | 🟢 -2.93% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 373.74 / 450.94 ms | 352.78 / 400.29 ms | -20.96 ms | 🟢 -5.61% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 347.69 / 423.03 ms | 248.22 / 343.26 ms | -99.47 ms | 🟢 -28.61% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 294.21 / 386.13 ms | 208.09 / 338.13 ms | -86.12 ms | 🟢 -29.27% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 402.65 / 505.73 ms | 281.11 / 387.35 ms | -121.53 ms | 🟢 -30.18% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 305.79 / 354.07 ms | 297.98 / 311.38 ms | -7.82 ms | 🟢 -2.56% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 400.24 / 500.14 ms | 301.39 / 371.79 ms | -98.86 ms | 🟢 -24.70% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 340.14 / 372.31 ms | 272.99 / 309.64 ms | -67.15 ms | 🟢 -19.74% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 351.05 / 519.12 ms | 298.21 / 371.20 ms | -52.84 ms | 🟢 -15.05% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 349.69 / 361.10 ms | 296.06 / 315.78 ms | -53.63 ms | 🟢 -15.34% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 310.73 / 428.54 ms | 297.17 / 357.16 ms | -13.56 ms | 🟢 -4.36% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 322.42 / 352.44 ms | 288.04 / 297.32 ms | -34.38 ms | 🟢 -10.66% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 364.26 / 401.30 ms | 268.85 / 321.40 ms | -95.41 ms | 🟢 -26.19% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 307.87 / 433.58 ms | 191.17 / 391.82 ms | -116.70 ms | 🟢 -37.91% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 279.72 / 445.88 ms | 266.39 / 303.08 ms | -13.33 ms | 🟢 -4.77% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 307.66 / 397.19 ms | 189.80 / 289.97 ms | -117.86 ms | 🟢 -38.31% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-template:first | 1178.58 / 1197.28 ms | 1170.62 / 1340.97 ms | -7.96 ms | 🟢 -0.68% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-template:repeat | 1202.35 / 1228.10 ms | 1150.27 / 1263.92 ms | -52.08 ms | 🟢 -4.33% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:edit | 259.09 / 326.14 ms | 222.42 / 276.32 ms | -36.67 ms | 🟢 -14.15% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:restore | 220.33 / 251.11 ms | 209.72 / 236.08 ms | -10.61 ms | 🟢 -4.82% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:edit | 287.23 / 310.87 ms | 193.64 / 290.13 ms | -93.59 ms | 🟢 -32.58% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:restore | 212.26 / 261.13 ms | 209.31 / 237.36 ms | -2.95 ms | 🟢 -1.39% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:edit | 284.85 / 320.53 ms | 269.31 / 290.43 ms | -15.55 ms | 🟢 -5.46% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:restore | 222.30 / 277.59 ms | 204.78 / 235.54 ms | -17.52 ms | 🟢 -7.88% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:edit | 293.64 / 311.40 ms | 219.59 / 278.78 ms | -74.05 ms | 🟢 -25.22% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:restore | 212.62 / 231.13 ms | 212.99 / 228.10 ms | 0.37 ms | 0.17% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:edit | 298.46 / 340.85 ms | 184.32 / 279.09 ms | -114.14 ms | 🟢 -38.24% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:restore | 222.12 / 287.09 ms | 210.91 / 229.81 ms | -11.21 ms | 🟢 -5.04% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:edit | 291.86 / 349.55 ms | 180.22 / 273.30 ms | -111.64 ms | 🟢 -38.25% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:restore | 211.21 / 266.99 ms | 210.60 / 235.48 ms | -0.61 ms | 🟢 -0.29% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:edit | 297.90 / 312.36 ms | 175.99 / 289.59 ms | -121.91 ms | 🟢 -40.92% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:restore | 210.88 / 264.44 ms | 209.69 / 238.64 ms | -1.19 ms | 🟢 -0.56% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:edit | 291.74 / 311.56 ms | 181.22 / 285.79 ms | -110.52 ms | 🟢 -37.88% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:restore | 212.07 / 237.68 ms | 211.32 / 223.11 ms | -0.75 ms | 🟢 -0.36% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:edit | 342.47 / 405.55 ms | 308.22 / 370.61 ms | -34.25 ms | 🟢 -10.00% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:restore | 350.43 / 379.66 ms | 246.11 / 342.44 ms | -104.32 ms | 🟢 -29.77% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:edit | 261.83 / 360.84 ms | 251.56 / 275.10 ms | -10.27 ms | 🟢 -3.92% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:restore | 216.41 / 339.79 ms | 204.87 / 216.33 ms | -11.54 ms | 🟢 -5.33% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:edit | 280.42 / 316.54 ms | 266.08 / 290.31 ms | -14.34 ms | 🟢 -5.11% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:restore | 214.66 / 301.63 ms | 217.70 / 234.27 ms | 3.04 ms | 1.41% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:edit | 300.93 / 365.28 ms | 258.83 / 294.46 ms | -42.10 ms | 🟢 -13.99% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:restore | 215.09 / 304.19 ms | 209.65 / 219.58 ms | -5.44 ms | 🟢 -2.53% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:edit | 308.64 / 344.25 ms | 179.62 / 274.50 ms | -129.03 ms | 🟢 -41.81% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:restore | 213.18 / 238.14 ms | 209.62 / 223.46 ms | -3.57 ms | 🟢 -1.67% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:edit | 298.77 / 324.23 ms | 176.41 / 273.10 ms | -122.36 ms | 🟢 -40.95% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:restore | 216.35 / 255.28 ms | 212.49 / 261.89 ms | -3.85 ms | 🟢 -1.78% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:edit | 295.80 / 309.28 ms | 174.28 / 273.39 ms | -121.52 ms | 🟢 -41.08% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:restore | 211.74 / 298.75 ms | 201.26 / 216.80 ms | -10.48 ms | 🟢 -4.95% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:edit | 298.83 / 354.04 ms | 185.70 / 282.79 ms | -113.13 ms | 🟢 -37.86% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:restore | 212.39 / 292.25 ms | 209.20 / 229.89 ms | -3.20 ms | 🟢 -1.51% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:first | 1252.88 / 1383.60 ms | 1198.94 / 2102.00 ms | -53.94 ms | 🟢 -4.31% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:repeat | 1194.73 / 1254.10 ms | 1213.45 / 1449.34 ms | 18.72 ms | 1.57% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:edit | 285.40 / 426.92 ms | 255.19 / 302.42 ms | -30.21 ms | 🟢 -10.58% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:restore | 216.36 / 307.34 ms | 195.09 / 201.70 ms | -21.27 ms | 🟢 -9.83% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:edit | 287.13 / 306.17 ms | 189.72 / 288.68 ms | -97.41 ms | 🟢 -33.93% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:restore | 213.74 / 323.68 ms | 207.53 / 246.67 ms | -6.21 ms | 🟢 -2.91% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:edit | 293.15 / 303.72 ms | 185.00 / 285.79 ms | -108.16 ms | 🟢 -36.89% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:restore | 210.02 / 305.53 ms | 208.37 / 217.03 ms | -1.65 ms | 🟢 -0.78% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:edit | 288.69 / 316.92 ms | 185.05 / 280.20 ms | -103.65 ms | 🟢 -35.90% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:restore | 211.88 / 284.96 ms | 207.17 / 226.37 ms | -4.70 ms | 🟢 -2.22% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:edit | 292.02 / 324.68 ms | 176.93 / 272.56 ms | -115.09 ms | 🟢 -39.41% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:restore | 211.18 / 311.68 ms | 209.38 / 217.16 ms | -1.80 ms | 🟢 -0.85% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:edit | 294.41 / 324.95 ms | 178.19 / 284.38 ms | -116.22 ms | 🟢 -39.47% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:restore | 211.60 / 306.80 ms | 206.65 / 214.20 ms | -4.95 ms | 🟢 -2.34% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:edit | 292.78 / 345.40 ms | 179.63 / 270.34 ms | -113.15 ms | 🟢 -38.65% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:restore | 210.12 / 272.45 ms | 209.49 / 223.47 ms | -0.63 ms | 🟢 -0.30% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:edit | 292.37 / 353.01 ms | 177.75 / 288.67 ms | -114.63 ms | 🟢 -39.21% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:restore | 209.84 / 343.67 ms | 210.01 / 215.40 ms | 0.17 ms | 0.08% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:edit | 644.81 / 768.94 ms | 612.02 / 776.98 ms | -32.79 ms | 🟢 -5.09% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:restore | 589.61 / 638.83 ms | 544.52 / 633.96 ms | -45.09 ms | 🟢 -7.65% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:edit | 600.70 / 661.78 ms | 559.86 / 635.55 ms | -40.85 ms | 🟢 -6.80% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:restore | 523.61 / 649.34 ms | 484.70 / 592.29 ms | -38.92 ms | 🟢 -7.43% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:edit | 908.43 / 948.73 ms | 692.49 / 760.22 ms | -215.95 ms | 🟢 -23.77% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:restore | 329.32 / 381.01 ms | 271.64 / 350.40 ms | -57.69 ms | 🟢 -17.52% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:edit | 252.18 / 331.18 ms | 244.31 / 276.62 ms | -7.87 ms | 🟢 -3.12% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:restore | 272.87 / 346.33 ms | 189.92 / 214.10 ms | -82.96 ms | 🟢 -30.40% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:edit | 295.00 / 321.65 ms | 183.14 / 301.09 ms | -111.85 ms | 🟢 -37.92% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:restore | 212.03 / 298.29 ms | 203.09 / 216.68 ms | -8.94 ms | 🟢 -4.22% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:edit | 295.27 / 320.88 ms | 183.65 / 265.62 ms | -111.61 ms | 🟢 -37.80% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:restore | 210.16 / 280.68 ms | 205.75 / 215.49 ms | -4.41 ms | 🟢 -2.10% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:edit | 293.42 / 313.57 ms | 182.54 / 269.83 ms | -110.87 ms | 🟢 -37.79% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:restore | 210.65 / 296.54 ms | 210.52 / 233.36 ms | -0.12 ms | 🟢 -0.06% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:edit | 295.18 / 300.79 ms | 179.43 / 274.45 ms | -115.75 ms | 🟢 -39.21% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:restore | 204.67 / 233.32 ms | 210.55 / 241.94 ms | 5.88 ms | 2.87% | 20 | 未执行 | ✅ passed |
| auto-build:1:manual:first | 1188.18 / 1276.60 ms | 1114.57 / 1162.01 ms | -73.61 ms | 🟢 -6.20% | 7 | 未执行 | ✅ passed |
| auto-build:1:manual:repeat | 930.74 / 1013.63 ms | 878.72 / 891.54 ms | -52.02 ms | 🟢 -5.59% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:edit | 426.07 / 460.27 ms | 369.77 / 406.29 ms | -56.30 ms | 🟢 -13.21% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:restore | 219.15 / 268.72 ms | 177.67 / 224.87 ms | -41.48 ms | 🟢 -18.93% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:edit | 217.88 / 267.19 ms | 234.32 / 248.04 ms | 16.45 ms | 🔴 7.55% | 20 | 🔴 -14.71% | 🔴 unstable |
| auto-hmr:1:manual:repeat:restore | 224.07 / 287.59 ms | 225.17 / 239.74 ms | 1.10 ms | 0.49% | 20 | 未执行 | ✅ passed |
| auto-build:1:automatic:first | 944.69 / 1028.93 ms | 893.61 / 979.64 ms | -51.08 ms | 🟢 -5.41% | 7 | 未执行 | ✅ passed |
| auto-build:1:automatic:repeat | 930.26 / 952.74 ms | 888.79 / 992.94 ms | -41.47 ms | 🟢 -4.46% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:edit | 406.71 / 459.00 ms | 325.34 / 381.50 ms | -81.37 ms | 🟢 -20.01% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:restore | 270.37 / 284.38 ms | 185.12 / 207.27 ms | -85.25 ms | 🟢 -31.53% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:edit | 229.66 / 271.73 ms | 234.51 / 249.57 ms | 4.86 ms | 2.11% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:restore | 232.29 / 271.93 ms | 220.83 / 253.17 ms | -11.46 ms | 🟢 -4.93% | 20 | 未执行 | ✅ passed |
| auto-build:20:manual:first | 940.35 / 961.09 ms | 889.25 / 942.30 ms | -51.10 ms | 🟢 -5.43% | 7 | 未执行 | ✅ passed |
| auto-build:20:manual:repeat | 921.44 / 937.96 ms | 886.82 / 931.10 ms | -34.62 ms | 🟢 -3.76% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:edit | 456.06 / 491.18 ms | 378.28 / 439.17 ms | -77.78 ms | 🟢 -17.06% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:restore | 285.44 / 298.64 ms | 200.68 / 212.30 ms | -84.76 ms | 🟢 -29.69% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:edit | 214.58 / 238.44 ms | 230.02 / 239.05 ms | 15.44 ms | 🔴 7.19% | 20 | 🔴 20.72% | 🔴 regression |
| auto-hmr:20:manual:repeat:restore | 232.12 / 308.21 ms | 179.72 / 239.74 ms | -52.40 ms | 🟢 -22.57% | 20 | 未执行 | ✅ passed |
| auto-build:20:automatic:first | 936.66 / 1035.32 ms | 906.53 / 1189.66 ms | -30.13 ms | 🟢 -3.22% | 7 | 未执行 | ✅ passed |
| auto-build:20:automatic:repeat | 923.28 / 982.06 ms | 891.92 / 945.67 ms | -31.36 ms | 🟢 -3.40% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:edit | 461.12 / 496.10 ms | 371.91 / 478.84 ms | -89.21 ms | 🟢 -19.35% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:restore | 226.04 / 249.85 ms | 217.24 / 243.27 ms | -8.80 ms | 🟢 -3.89% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:edit | 232.93 / 264.73 ms | 227.02 / 234.55 ms | -5.91 ms | 🟢 -2.54% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:restore | 256.17 / 323.10 ms | 130.87 / 251.41 ms | -125.29 ms | 🟢 -48.91% | 20 | 未执行 | ✅ passed |
| auto-build:50:manual:first | 920.86 / 1014.35 ms | 898.80 / 977.52 ms | -22.07 ms | 🟢 -2.40% | 7 | 未执行 | ✅ passed |
| auto-build:50:manual:repeat | 924.53 / 1056.11 ms | 880.01 / 899.02 ms | -44.52 ms | 🟢 -4.82% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:edit | 516.61 / 549.03 ms | 448.13 / 499.38 ms | -68.48 ms | 🟢 -13.26% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:restore | 290.57 / 307.27 ms | 202.29 / 218.79 ms | -88.28 ms | 🟢 -30.38% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:repeat:edit | 219.54 / 234.04 ms | 239.97 / 269.50 ms | 20.43 ms | 🔴 9.31% | 20 | 🔴 13.47% | 🔴 regression |
| auto-hmr:50:manual:repeat:restore | 236.58 / 370.60 ms | 234.86 / 254.66 ms | -1.72 ms | 🟢 -0.73% | 20 | 未执行 | ✅ passed |
| auto-build:50:automatic:first | 933.75 / 997.66 ms | 910.68 / 918.63 ms | -23.07 ms | 🟢 -2.47% | 7 | 未执行 | ✅ passed |
| auto-build:50:automatic:repeat | 933.59 / 956.22 ms | 902.71 / 929.88 ms | -30.88 ms | 🟢 -3.31% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:edit | 550.64 / 614.05 ms | 479.40 / 554.28 ms | -71.24 ms | 🟢 -12.94% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:restore | 217.04 / 237.41 ms | 222.07 / 237.39 ms | 5.03 ms | 2.32% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:edit | 178.54 / 237.12 ms | 226.08 / 246.05 ms | 47.54 ms | 🔴 26.63% | 20 | 🔴 4.85% | 🔴 unstable |
| auto-hmr:50:automatic:repeat:restore | 237.12 / 293.38 ms | 220.34 / 246.42 ms | -16.78 ms | 🟢 -7.08% | 20 | 未执行 | ✅ passed |
| auto-build:69:manual:first | 926.92 / 999.46 ms | 897.18 / 974.07 ms | -29.73 ms | 🟢 -3.21% | 7 | 未执行 | ✅ passed |
| auto-build:69:manual:repeat | 922.72 / 944.85 ms | 902.46 / 995.47 ms | -20.26 ms | 🟢 -2.20% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:edit | 533.11 / 574.38 ms | 418.77 / 499.05 ms | -114.34 ms | 🟢 -21.45% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:restore | 289.67 / 311.05 ms | 218.30 / 282.71 ms | -71.37 ms | 🟢 -24.64% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:edit | 222.40 / 333.03 ms | 226.73 / 261.85 ms | 4.32 ms | 1.94% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:restore | 237.19 / 354.20 ms | 226.23 / 265.43 ms | -10.95 ms | 🟢 -4.62% | 20 | 未执行 | ✅ passed |
| auto-build:69:automatic:first | 948.37 / 963.90 ms | 911.19 / 925.90 ms | -37.18 ms | 🟢 -3.92% | 7 | 未执行 | ✅ passed |
| auto-build:69:automatic:repeat | 933.33 / 956.37 ms | 903.57 / 919.05 ms | -29.76 ms | 🟢 -3.19% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:edit | 533.97 / 614.90 ms | 547.90 / 562.25 ms | 13.92 ms | 2.61% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:restore | 230.96 / 247.12 ms | 218.24 / 232.66 ms | -12.72 ms | 🟢 -5.51% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:edit | 233.51 / 239.29 ms | 178.13 / 266.21 ms | -55.38 ms | 🟢 -23.72% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:restore | 233.48 / 296.30 ms | 222.49 / 244.17 ms | -10.99 ms | 🟢 -4.71% | 20 | 未执行 | ✅ passed |
