# 分场景门禁

单位为毫秒。每行按同场景两侧中位数判断，变化大于 5% 时追加一次等量确认。

| 场景 | 基线 P50 / P95 | 当前 P50 / P95 | P50 增量 | 变化 | 样本对 | 复核变化 | 结论 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| build:weapp-vite-tailwindcss-tdesign-template:first | 5005.30 / 6856.05 ms | 3651.17 / 3940.49 ms | -1354.13 ms | 🟢 -27.05% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-tailwindcss-tdesign-template:repeat | 4430.17 / 4869.52 ms | 3208.77 / 3398.79 ms | -1221.40 ms | 🟢 -27.57% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 318.85 / 371.22 ms | 264.36 / 298.47 ms | -54.49 ms | 🟢 -17.09% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 297.50 / 317.86 ms | 296.88 / 314.03 ms | -0.62 ms | 🟢 -0.21% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 272.13 / 372.99 ms | 267.85 / 291.94 ms | -4.28 ms | 🟢 -1.57% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 323.29 / 339.16 ms | 189.79 / 236.92 ms | -133.50 ms | 🟢 -41.30% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 403.53 / 419.55 ms | 281.64 / 298.32 ms | -121.89 ms | 🟢 -30.21% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 349.37 / 370.43 ms | 213.96 / 299.09 ms | -135.41 ms | 🟢 -38.76% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 310.76 / 406.99 ms | 277.07 / 293.40 ms | -33.69 ms | 🟢 -10.84% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 363.12 / 371.46 ms | 205.02 / 223.26 ms | -158.10 ms | 🟢 -43.54% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 315.83 / 418.40 ms | 273.29 / 297.68 ms | -42.54 ms | 🟢 -13.47% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 346.86 / 375.07 ms | 209.12 / 323.54 ms | -137.74 ms | 🟢 -39.71% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 317.18 / 409.30 ms | 278.81 / 289.75 ms | -38.37 ms | 🟢 -12.10% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 320.65 / 363.48 ms | 209.25 / 216.30 ms | -111.41 ms | 🟢 -34.74% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 268.53 / 384.35 ms | 241.79 / 283.37 ms | -26.74 ms | 🟢 -9.96% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 319.54 / 336.47 ms | 186.62 / 259.57 ms | -132.92 ms | 🟢 -41.60% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 290.11 / 375.39 ms | 269.31 / 283.06 ms | -20.80 ms | 🟢 -7.17% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 318.43 / 340.32 ms | 185.33 / 205.89 ms | -133.11 ms | 🟢 -41.80% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 765.61 / 862.36 ms | 686.84 / 803.53 ms | -78.77 ms | 🟢 -10.29% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 382.78 / 448.98 ms | 297.55 / 356.48 ms | -85.23 ms | 🟢 -22.27% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 349.24 / 368.34 ms | 251.05 / 277.49 ms | -98.19 ms | 🟢 -28.12% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 293.04 / 350.39 ms | 184.91 / 189.95 ms | -108.13 ms | 🟢 -36.90% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 387.02 / 418.59 ms | 275.96 / 346.44 ms | -111.07 ms | 🟢 -28.70% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 347.87 / 361.89 ms | 211.89 / 282.25 ms | -135.99 ms | 🟢 -39.09% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 396.06 / 523.10 ms | 282.98 / 300.45 ms | -113.08 ms | 🟢 -28.55% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 346.20 / 362.03 ms | 205.26 / 277.52 ms | -140.94 ms | 🟢 -40.71% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 388.67 / 415.05 ms | 277.26 / 294.23 ms | -111.40 ms | 🟢 -28.66% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 345.10 / 355.46 ms | 207.11 / 274.54 ms | -137.99 ms | 🟢 -39.98% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 408.17 / 432.88 ms | 283.06 / 408.15 ms | -125.10 ms | 🟢 -30.65% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 324.18 / 351.88 ms | 206.48 / 371.31 ms | -117.71 ms | 🟢 -36.31% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 375.76 / 383.74 ms | 240.46 / 294.62 ms | -135.30 ms | 🟢 -36.01% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 305.07 / 354.16 ms | 186.28 / 247.90 ms | -118.78 ms | 🟢 -38.94% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 345.46 / 415.03 ms | 263.79 / 281.15 ms | -81.67 ms | 🟢 -23.64% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 297.74 / 325.17 ms | 177.81 / 204.89 ms | -119.93 ms | 🟢 -40.28% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-template:first | 1172.81 / 1361.05 ms | 1133.69 / 1162.82 ms | -39.12 ms | 🟢 -3.34% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-template:repeat | 1199.62 / 1360.36 ms | 1167.10 / 1237.50 ms | -32.51 ms | 🟢 -2.71% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:edit | 238.76 / 322.95 ms | 185.20 / 283.95 ms | -53.55 ms | 🟢 -22.43% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:restore | 219.33 / 386.44 ms | 208.83 / 216.61 ms | -10.51 ms | 🟢 -4.79% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:edit | 292.95 / 302.58 ms | 186.21 / 274.70 ms | -106.74 ms | 🟢 -36.44% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:restore | 213.31 / 294.09 ms | 213.06 / 228.84 ms | -0.25 ms | 🟢 -0.11% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:edit | 273.45 / 314.85 ms | 265.76 / 287.30 ms | -7.70 ms | 🟢 -2.81% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:restore | 212.22 / 270.60 ms | 216.35 / 233.00 ms | 4.13 ms | 1.94% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:edit | 296.26 / 328.24 ms | 177.13 / 265.44 ms | -119.13 ms | 🟢 -40.21% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:restore | 211.51 / 236.01 ms | 205.46 / 229.92 ms | -6.05 ms | 🟢 -2.86% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:edit | 298.26 / 308.32 ms | 188.36 / 284.55 ms | -109.90 ms | 🟢 -36.85% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:restore | 210.52 / 225.95 ms | 211.49 / 217.82 ms | 0.96 ms | 0.46% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:edit | 296.08 / 326.64 ms | 181.53 / 271.37 ms | -114.55 ms | 🟢 -38.69% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:restore | 210.66 / 299.78 ms | 211.00 / 221.87 ms | 0.34 ms | 0.16% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:edit | 294.83 / 302.92 ms | 182.49 / 270.87 ms | -112.35 ms | 🟢 -38.11% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:restore | 209.91 / 216.88 ms | 210.16 / 215.93 ms | 0.25 ms | 0.12% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:edit | 298.74 / 329.63 ms | 176.50 / 190.90 ms | -122.25 ms | 🟢 -40.92% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:restore | 209.50 / 217.29 ms | 212.97 / 220.37 ms | 3.47 ms | 1.66% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:edit | 355.79 / 420.57 ms | 322.64 / 448.55 ms | -33.16 ms | 🟢 -9.32% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:restore | 339.60 / 394.64 ms | 246.49 / 328.46 ms | -93.11 ms | 🟢 -27.42% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:edit | 266.48 / 293.19 ms | 259.32 / 303.43 ms | -7.16 ms | 🟢 -2.69% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:restore | 311.79 / 346.83 ms | 208.90 / 215.88 ms | -102.89 ms | 🟢 -33.00% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:edit | 277.06 / 326.69 ms | 267.05 / 295.21 ms | -10.01 ms | 🟢 -3.61% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:restore | 208.37 / 220.62 ms | 219.09 / 230.61 ms | 10.72 ms | 🔴 5.15% | 20 | 🔴 1.91% | 🔴 unstable |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:edit | 289.65 / 313.37 ms | 167.11 / 280.63 ms | -122.54 ms | 🟢 -42.31% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:restore | 214.21 / 297.76 ms | 211.33 / 230.33 ms | -2.88 ms | 🟢 -1.34% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:edit | 298.61 / 322.55 ms | 185.80 / 274.87 ms | -112.81 ms | 🟢 -37.78% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:restore | 209.28 / 229.41 ms | 210.81 / 217.72 ms | 1.52 ms | 0.73% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:edit | 296.38 / 317.65 ms | 177.94 / 190.50 ms | -118.44 ms | 🟢 -39.96% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:restore | 211.57 / 216.64 ms | 212.76 / 217.92 ms | 1.20 ms | 0.57% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:edit | 296.70 / 308.57 ms | 181.19 / 283.09 ms | -115.52 ms | 🟢 -38.93% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:restore | 212.74 / 216.75 ms | 207.08 / 234.36 ms | -5.66 ms | 🟢 -2.66% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:edit | 302.60 / 319.87 ms | 184.01 / 272.01 ms | -118.59 ms | 🟢 -39.19% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:restore | 207.84 / 218.53 ms | 211.53 / 217.54 ms | 3.69 ms | 1.78% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:first | 1213.97 / 1514.64 ms | 1193.87 / 1294.37 ms | -20.09 ms | 🟢 -1.66% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:repeat | 1237.20 / 1315.77 ms | 1177.29 / 1386.86 ms | -59.92 ms | 🟢 -4.84% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:edit | 301.57 / 364.39 ms | 261.62 / 306.74 ms | -39.95 ms | 🟢 -13.25% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:restore | 216.52 / 305.80 ms | 194.79 / 220.75 ms | -21.73 ms | 🟢 -10.03% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:edit | 293.02 / 312.30 ms | 190.40 / 300.38 ms | -102.63 ms | 🟢 -35.02% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:restore | 212.48 / 308.09 ms | 198.84 / 223.66 ms | -13.63 ms | 🟢 -6.42% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:edit | 290.59 / 303.37 ms | 193.41 / 280.92 ms | -97.18 ms | 🟢 -33.44% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:restore | 208.65 / 214.78 ms | 208.65 / 216.56 ms | -0.00 ms | 🟢 -0.00% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:edit | 297.82 / 318.61 ms | 183.20 / 272.36 ms | -114.63 ms | 🟢 -38.49% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:restore | 210.76 / 227.97 ms | 208.89 / 217.37 ms | -1.87 ms | 🟢 -0.89% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:edit | 296.56 / 306.14 ms | 176.91 / 187.46 ms | -119.65 ms | 🟢 -40.35% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:restore | 211.76 / 257.22 ms | 208.95 / 214.41 ms | -2.81 ms | 🟢 -1.33% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:edit | 296.60 / 315.25 ms | 178.06 / 196.08 ms | -118.54 ms | 🟢 -39.97% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:restore | 208.70 / 219.41 ms | 208.35 / 215.08 ms | -0.34 ms | 🟢 -0.16% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:edit | 295.04 / 317.79 ms | 180.19 / 265.50 ms | -114.85 ms | 🟢 -38.93% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:restore | 209.13 / 214.68 ms | 209.76 / 234.53 ms | 0.63 ms | 0.30% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:edit | 294.60 / 314.81 ms | 177.32 / 275.09 ms | -117.29 ms | 🟢 -39.81% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:restore | 212.58 / 231.52 ms | 209.82 / 236.98 ms | -2.76 ms | 🟢 -1.30% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:edit | 632.47 / 825.11 ms | 434.91 / 523.91 ms | -197.56 ms | 🟢 -31.24% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:restore | 598.18 / 641.76 ms | 366.18 / 420.85 ms | -232.00 ms | 🟢 -38.78% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:edit | 578.89 / 655.95 ms | 349.49 / 388.93 ms | -229.40 ms | 🟢 -39.63% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:restore | 535.12 / 647.98 ms | 360.91 / 400.35 ms | -174.21 ms | 🟢 -32.56% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:edit | 910.06 / 1115.44 ms | 677.41 / 867.35 ms | -232.66 ms | 🟢 -25.56% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:restore | 324.98 / 383.79 ms | 274.92 / 331.55 ms | -50.06 ms | 🟢 -15.40% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:edit | 246.12 / 314.16 ms | 246.39 / 338.57 ms | 0.27 ms | 0.11% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:restore | 239.78 / 345.71 ms | 189.96 / 209.90 ms | -49.82 ms | 🟢 -20.78% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:edit | 291.69 / 301.41 ms | 185.17 / 278.65 ms | -106.52 ms | 🟢 -36.52% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:restore | 206.24 / 289.11 ms | 206.67 / 216.38 ms | 0.42 ms | 0.21% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:edit | 298.36 / 318.97 ms | 183.19 / 192.17 ms | -115.17 ms | 🟢 -38.60% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:restore | 207.37 / 286.07 ms | 205.81 / 212.03 ms | -1.56 ms | 🟢 -0.75% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:edit | 295.85 / 311.25 ms | 176.28 / 246.79 ms | -119.58 ms | 🟢 -40.42% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:restore | 211.62 / 216.22 ms | 206.12 / 274.35 ms | -5.50 ms | 🟢 -2.60% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:edit | 295.70 / 300.49 ms | 178.80 / 273.98 ms | -116.90 ms | 🟢 -39.53% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:restore | 208.42 / 214.72 ms | 210.48 / 216.95 ms | 2.06 ms | 0.99% | 20 | 未执行 | ✅ passed |
| auto-build:1:manual:first | 1146.49 / 1226.02 ms | 1112.59 / 1199.91 ms | -33.90 ms | 🟢 -2.96% | 7 | 未执行 | ✅ passed |
| auto-build:1:manual:repeat | 926.63 / 1021.65 ms | 891.38 / 961.79 ms | -35.25 ms | 🟢 -3.80% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:edit | 383.67 / 467.06 ms | 382.95 / 439.83 ms | -0.71 ms | 🟢 -0.19% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:restore | 227.63 / 280.18 ms | 161.19 / 231.93 ms | -66.43 ms | 🟢 -29.19% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:edit | 197.07 / 269.41 ms | 117.01 / 234.82 ms | -80.06 ms | 🟢 -40.63% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:restore | 222.30 / 312.85 ms | 122.36 / 200.00 ms | -99.94 ms | 🟢 -44.96% | 20 | 未执行 | ✅ passed |
| auto-build:1:automatic:first | 936.61 / 964.62 ms | 908.98 / 928.59 ms | -27.63 ms | 🟢 -2.95% | 7 | 未执行 | ✅ passed |
| auto-build:1:automatic:repeat | 932.34 / 1100.97 ms | 893.57 / 940.11 ms | -38.77 ms | 🟢 -4.16% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:edit | 388.11 / 493.94 ms | 346.02 / 430.14 ms | -42.09 ms | 🟢 -10.85% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:restore | 260.86 / 287.61 ms | 162.55 / 205.85 ms | -98.31 ms | 🟢 -37.69% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:edit | 225.27 / 280.20 ms | 118.91 / 230.86 ms | -106.36 ms | 🟢 -47.21% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:restore | 226.99 / 300.63 ms | 117.13 / 252.06 ms | -109.85 ms | 🟢 -48.40% | 20 | 未执行 | ✅ passed |
| auto-build:20:manual:first | 931.88 / 976.24 ms | 895.83 / 908.02 ms | -36.05 ms | 🟢 -3.87% | 7 | 未执行 | ✅ passed |
| auto-build:20:manual:repeat | 931.63 / 994.54 ms | 879.06 / 888.49 ms | -52.57 ms | 🟢 -5.64% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:edit | 476.14 / 488.23 ms | 393.54 / 430.30 ms | -82.60 ms | 🟢 -17.35% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:restore | 285.29 / 373.64 ms | 166.44 / 190.12 ms | -118.85 ms | 🟢 -41.66% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:edit | 223.28 / 566.31 ms | 119.18 / 236.97 ms | -104.10 ms | 🟢 -46.62% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:restore | 187.11 / 292.98 ms | 120.54 / 208.84 ms | -66.58 ms | 🟢 -35.58% | 20 | 未执行 | ✅ passed |
| auto-build:20:automatic:first | 935.75 / 959.56 ms | 904.34 / 1059.96 ms | -31.41 ms | 🟢 -3.36% | 7 | 未执行 | ✅ passed |
| auto-build:20:automatic:repeat | 948.53 / 1095.38 ms | 907.12 / 967.20 ms | -41.42 ms | 🟢 -4.37% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:edit | 449.44 / 531.74 ms | 426.54 / 496.29 ms | -22.90 ms | 🟢 -5.09% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:restore | 222.22 / 236.24 ms | 200.09 / 235.71 ms | -22.13 ms | 🟢 -9.96% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:edit | 215.60 / 265.01 ms | 117.71 / 235.71 ms | -97.90 ms | 🟢 -45.41% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:restore | 178.06 / 293.60 ms | 113.37 / 179.26 ms | -64.69 ms | 🟢 -36.33% | 20 | 未执行 | ✅ passed |
| auto-build:50:manual:first | 926.07 / 934.86 ms | 895.25 / 938.79 ms | -30.82 ms | 🟢 -3.33% | 7 | 未执行 | ✅ passed |
| auto-build:50:manual:repeat | 916.04 / 984.64 ms | 886.06 / 904.70 ms | -29.98 ms | 🟢 -3.27% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:edit | 517.02 / 557.06 ms | 413.69 / 562.36 ms | -103.33 ms | 🟢 -19.99% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:restore | 284.21 / 302.92 ms | 176.98 / 244.56 ms | -107.23 ms | 🟢 -37.73% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:repeat:edit | 212.78 / 235.71 ms | 132.32 / 248.43 ms | -80.46 ms | 🟢 -37.82% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:repeat:restore | 237.00 / 361.64 ms | 123.30 / 244.93 ms | -113.70 ms | 🟢 -47.97% | 20 | 未执行 | ✅ passed |
| auto-build:50:automatic:first | 935.77 / 999.58 ms | 900.56 / 1008.13 ms | -35.21 ms | 🟢 -3.76% | 7 | 未执行 | ✅ passed |
| auto-build:50:automatic:repeat | 934.23 / 941.62 ms | 908.66 / 927.92 ms | -25.57 ms | 🟢 -2.74% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:edit | 509.61 / 605.94 ms | 483.57 / 556.76 ms | -26.04 ms | 🟢 -5.11% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:restore | 222.90 / 268.70 ms | 185.77 / 199.23 ms | -37.13 ms | 🟢 -16.66% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:edit | 223.25 / 238.05 ms | 120.29 / 235.44 ms | -102.96 ms | 🟢 -46.12% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:restore | 232.68 / 314.24 ms | 112.11 / 232.63 ms | -120.58 ms | 🟢 -51.82% | 20 | 未执行 | ✅ passed |
| auto-build:69:manual:first | 935.84 / 949.58 ms | 901.63 / 915.45 ms | -34.21 ms | 🟢 -3.66% | 7 | 未执行 | ✅ passed |
| auto-build:69:manual:repeat | 939.79 / 1004.01 ms | 898.18 / 1065.11 ms | -41.61 ms | 🟢 -4.43% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:edit | 499.48 / 590.35 ms | 474.08 / 551.77 ms | -25.40 ms | 🟢 -5.09% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:restore | 295.79 / 434.27 ms | 198.47 / 274.90 ms | -97.32 ms | 🟢 -32.90% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:edit | 231.61 / 355.49 ms | 220.17 / 246.27 ms | -11.44 ms | 🟢 -4.94% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:restore | 235.08 / 383.27 ms | 196.81 / 270.67 ms | -38.27 ms | 🟢 -16.28% | 20 | 未执行 | ✅ passed |
| auto-build:69:automatic:first | 945.76 / 974.70 ms | 907.35 / 914.64 ms | -38.41 ms | 🟢 -4.06% | 7 | 未执行 | ✅ passed |
| auto-build:69:automatic:repeat | 940.89 / 959.59 ms | 896.91 / 953.86 ms | -43.98 ms | 🟢 -4.67% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:edit | 568.52 / 610.13 ms | 525.66 / 633.16 ms | -42.85 ms | 🟢 -7.54% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:restore | 226.54 / 254.82 ms | 199.39 / 220.08 ms | -27.15 ms | 🟢 -11.99% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:edit | 201.88 / 246.29 ms | 221.41 / 236.18 ms | 19.53 ms | 🔴 9.68% | 20 | 🔴 -1.03% | 🔴 unstable |
| auto-hmr:69:automatic:repeat:restore | 220.37 / 385.89 ms | 115.81 / 233.16 ms | -104.55 ms | 🟢 -47.45% | 20 | 未执行 | ✅ passed |
