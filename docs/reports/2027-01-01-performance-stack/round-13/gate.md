# 分场景门禁

单位为毫秒。每行按同场景两侧中位数判断，变化大于 5% 时追加一次等量确认。

| 场景 | 基线 P50 / P95 | 当前 P50 / P95 | P50 增量 | 变化 | 样本对 | 复核变化 | 结论 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| build:weapp-vite-tailwindcss-tdesign-template:first | 4816.89 / 5265.91 ms | 4557.96 / 4716.77 ms | -258.93 ms | 🟢 -5.38% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-tailwindcss-tdesign-template:repeat | 4298.54 / 4497.49 ms | 3937.26 / 4195.62 ms | -361.28 ms | 🟢 -8.40% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 320.93 / 373.70 ms | 303.43 / 380.73 ms | -17.51 ms | 🟢 -5.46% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 282.53 / 309.62 ms | 296.06 / 388.20 ms | 13.54 ms | 4.79% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 273.64 / 372.89 ms | 277.08 / 370.92 ms | 3.44 ms | 1.26% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 316.49 / 337.51 ms | 316.39 / 339.17 ms | -0.11 ms | 🟢 -0.03% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 399.44 / 419.50 ms | 400.58 / 506.69 ms | 1.14 ms | 0.28% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 343.36 / 371.14 ms | 363.42 / 393.86 ms | 20.06 ms | 🔴 5.84% | 20 | 🔴 -0.51% | 🔴 unstable |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 316.17 / 418.55 ms | 314.47 / 422.33 ms | -1.70 ms | 🟢 -0.54% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 359.64 / 421.78 ms | 358.67 / 366.75 ms | -0.96 ms | 🟢 -0.27% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 321.44 / 414.46 ms | 316.42 / 398.19 ms | -5.02 ms | 🟢 -1.56% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 328.61 / 368.47 ms | 331.65 / 368.05 ms | 3.04 ms | 0.92% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 323.60 / 429.90 ms | 316.95 / 423.96 ms | -6.65 ms | 🟢 -2.06% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 319.96 / 425.06 ms | 308.64 / 357.30 ms | -11.32 ms | 🟢 -3.54% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 269.09 / 376.95 ms | 266.46 / 382.38 ms | -2.63 ms | 🟢 -0.98% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 318.78 / 341.24 ms | 317.74 / 332.19 ms | -1.05 ms | 🟢 -0.33% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 283.98 / 397.08 ms | 277.69 / 373.57 ms | -6.29 ms | 🟢 -2.21% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 317.19 / 419.56 ms | 317.73 / 347.10 ms | 0.54 ms | 0.17% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 835.30 / 912.41 ms | 799.86 / 881.98 ms | -35.44 ms | 🟢 -4.24% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 371.34 / 448.73 ms | 369.45 / 485.41 ms | -1.89 ms | 🟢 -0.51% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 345.34 / 360.93 ms | 345.53 / 368.69 ms | 0.20 ms | 0.06% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 285.12 / 326.91 ms | 304.93 / 384.39 ms | 19.81 ms | 🔴 6.95% | 20 | 🔴 -0.94% | 🔴 unstable |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 398.80 / 453.43 ms | 406.69 / 579.64 ms | 7.89 ms | 1.98% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 309.18 / 365.86 ms | 346.15 / 390.45 ms | 36.97 ms | 🔴 11.96% | 20 | 🔴 -2.59% | 🔴 unstable |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 410.80 / 539.71 ms | 408.22 / 423.32 ms | -2.57 ms | 🟢 -0.63% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 350.94 / 420.06 ms | 342.17 / 359.58 ms | -8.78 ms | 🟢 -2.50% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 375.38 / 487.52 ms | 409.20 / 429.31 ms | 33.81 ms | 🔴 9.01% | 20 | 🔴 -7.37% | 🔴 unstable |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 341.22 / 383.46 ms | 326.43 / 357.51 ms | -14.79 ms | 🟢 -4.34% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 406.89 / 526.64 ms | 391.08 / 444.44 ms | -15.81 ms | 🟢 -3.89% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 303.20 / 486.44 ms | 342.54 / 503.67 ms | 39.34 ms | 🔴 12.98% | 20 | 🔴 -5.57% | 🔴 unstable |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 366.72 / 402.13 ms | 372.75 / 420.53 ms | 6.03 ms | 1.64% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 316.57 / 368.38 ms | 301.93 / 321.99 ms | -14.64 ms | 🟢 -4.62% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 368.77 / 417.86 ms | 361.13 / 397.53 ms | -7.64 ms | 🟢 -2.07% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 311.92 / 363.63 ms | 310.90 / 322.66 ms | -1.02 ms | 🟢 -0.33% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-template:first | 1174.98 / 1184.78 ms | 1129.56 / 1152.52 ms | -45.42 ms | 🟢 -3.87% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-template:repeat | 1154.91 / 1190.63 ms | 1125.41 / 1171.18 ms | -29.50 ms | 🟢 -2.55% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:edit | 230.82 / 309.25 ms | 300.62 / 341.76 ms | 69.80 ms | 🔴 30.24% | 20 | 🔴 -5.67% | 🔴 unstable |
| hmr:classic:weapp-vite-template:app-json:first:restore | 218.25 / 239.26 ms | 211.61 / 314.96 ms | -6.64 ms | 🟢 -3.04% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:edit | 290.60 / 320.84 ms | 285.37 / 296.34 ms | -5.23 ms | 🟢 -1.80% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:restore | 211.37 / 236.51 ms | 210.19 / 235.88 ms | -1.18 ms | 🟢 -0.56% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:edit | 269.36 / 288.15 ms | 267.75 / 297.92 ms | -1.60 ms | 🟢 -0.60% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:restore | 213.73 / 279.17 ms | 213.62 / 306.11 ms | -0.11 ms | 🟢 -0.05% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:edit | 290.95 / 309.63 ms | 288.23 / 310.08 ms | -2.73 ms | 🟢 -0.94% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:restore | 211.67 / 230.06 ms | 213.72 / 226.74 ms | 2.05 ms | 0.97% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:edit | 290.80 / 328.51 ms | 293.29 / 323.84 ms | 2.49 ms | 0.86% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:restore | 211.08 / 272.82 ms | 214.05 / 331.17 ms | 2.97 ms | 1.41% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:edit | 289.37 / 296.66 ms | 293.09 / 315.33 ms | 3.73 ms | 1.29% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:restore | 211.52 / 228.73 ms | 209.03 / 261.93 ms | -2.50 ms | 🟢 -1.18% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:edit | 292.07 / 319.54 ms | 294.54 / 322.22 ms | 2.47 ms | 0.85% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:restore | 210.26 / 231.68 ms | 211.44 / 288.27 ms | 1.18 ms | 0.56% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:edit | 293.62 / 375.06 ms | 292.54 / 301.40 ms | -1.09 ms | 🟢 -0.37% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:restore | 210.86 / 304.32 ms | 210.09 / 233.63 ms | -0.78 ms | 🟢 -0.37% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:edit | 377.59 / 439.61 ms | 358.73 / 434.55 ms | -18.85 ms | 🟢 -4.99% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:restore | 335.05 / 377.03 ms | 307.61 / 378.94 ms | -27.45 ms | 🟢 -8.19% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:edit | 264.08 / 314.48 ms | 257.27 / 274.39 ms | -6.82 ms | 🟢 -2.58% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:restore | 290.02 / 336.71 ms | 209.86 / 315.35 ms | -80.16 ms | 🟢 -27.64% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:edit | 265.45 / 294.56 ms | 267.55 / 306.29 ms | 2.11 ms | 0.79% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:restore | 212.99 / 280.12 ms | 216.03 / 293.62 ms | 3.04 ms | 1.43% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:edit | 294.24 / 310.32 ms | 285.05 / 303.73 ms | -9.19 ms | 🟢 -3.12% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:restore | 209.08 / 219.73 ms | 212.56 / 251.92 ms | 3.48 ms | 1.66% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:edit | 292.43 / 318.16 ms | 299.54 / 328.44 ms | 7.10 ms | 2.43% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:restore | 218.81 / 307.23 ms | 210.24 / 233.09 ms | -8.57 ms | 🟢 -3.92% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:edit | 298.38 / 349.27 ms | 294.18 / 317.68 ms | -4.20 ms | 🟢 -1.41% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:restore | 210.66 / 270.15 ms | 208.60 / 224.80 ms | -2.06 ms | 🟢 -0.98% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:edit | 294.11 / 303.38 ms | 292.13 / 370.62 ms | -1.99 ms | 🟢 -0.68% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:restore | 211.22 / 311.87 ms | 212.97 / 264.41 ms | 1.74 ms | 0.83% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:edit | 293.54 / 324.79 ms | 293.41 / 316.98 ms | -0.12 ms | 🟢 -0.04% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:restore | 210.15 / 239.22 ms | 207.95 / 216.24 ms | -2.20 ms | 🟢 -1.05% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:first | 1161.51 / 1280.76 ms | 1169.32 / 1191.78 ms | 7.82 ms | 0.67% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:repeat | 1178.31 / 1198.63 ms | 1154.91 / 1206.16 ms | -23.40 ms | 🟢 -1.99% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:edit | 290.61 / 331.21 ms | 291.32 / 339.34 ms | 0.71 ms | 0.24% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:restore | 225.83 / 320.45 ms | 217.22 / 332.93 ms | -8.61 ms | 🟢 -3.81% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:edit | 288.18 / 304.15 ms | 278.06 / 299.33 ms | -10.11 ms | 🟢 -3.51% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:restore | 213.13 / 302.55 ms | 210.04 / 222.34 ms | -3.09 ms | 🟢 -1.45% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:edit | 291.77 / 327.15 ms | 302.60 / 318.61 ms | 10.83 ms | 3.71% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:restore | 213.53 / 315.97 ms | 204.34 / 217.17 ms | -9.19 ms | 🟢 -4.31% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:edit | 295.68 / 326.57 ms | 294.16 / 324.07 ms | -1.52 ms | 🟢 -0.51% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:restore | 211.30 / 303.30 ms | 201.21 / 216.34 ms | -10.09 ms | 🟢 -4.78% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:edit | 293.06 / 340.30 ms | 291.45 / 307.30 ms | -1.61 ms | 🟢 -0.55% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:restore | 211.21 / 312.00 ms | 208.09 / 240.91 ms | -3.12 ms | 🟢 -1.48% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:edit | 291.50 / 295.30 ms | 297.50 / 309.81 ms | 5.99 ms | 2.06% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:restore | 209.66 / 211.89 ms | 208.14 / 215.65 ms | -1.53 ms | 🟢 -0.73% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:edit | 293.30 / 305.55 ms | 291.29 / 301.66 ms | -2.01 ms | 🟢 -0.68% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:restore | 209.24 / 228.06 ms | 211.43 / 222.86 ms | 2.19 ms | 1.05% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:edit | 293.47 / 311.74 ms | 290.20 / 299.96 ms | -3.27 ms | 🟢 -1.11% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:restore | 210.62 / 224.17 ms | 210.67 / 231.22 ms | 0.05 ms | 0.02% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:edit | 640.98 / 705.28 ms | 659.16 / 721.46 ms | 18.18 ms | 2.84% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:restore | 593.64 / 638.07 ms | 578.09 / 632.12 ms | -15.56 ms | 🟢 -2.62% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:edit | 605.63 / 757.83 ms | 587.11 / 635.39 ms | -18.51 ms | 🟢 -3.06% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:restore | 599.06 / 640.58 ms | 557.59 / 639.58 ms | -41.47 ms | 🟢 -6.92% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:edit | 887.84 / 964.13 ms | 824.59 / 873.94 ms | -63.25 ms | 🟢 -7.12% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:restore | 348.32 / 399.20 ms | 318.59 / 382.98 ms | -29.73 ms | 🟢 -8.54% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:edit | 262.64 / 355.02 ms | 254.94 / 297.30 ms | -7.70 ms | 🟢 -2.93% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:restore | 317.50 / 344.19 ms | 251.10 / 374.20 ms | -66.40 ms | 🟢 -20.91% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:edit | 286.34 / 330.28 ms | 286.26 / 343.72 ms | -0.09 ms | 🟢 -0.03% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:restore | 210.14 / 340.13 ms | 205.05 / 249.81 ms | -5.09 ms | 🟢 -2.42% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:edit | 292.99 / 341.54 ms | 300.25 / 315.39 ms | 7.27 ms | 2.48% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:restore | 209.39 / 263.30 ms | 189.48 / 289.83 ms | -19.91 ms | 🟢 -9.51% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:edit | 291.21 / 316.47 ms | 290.35 / 297.12 ms | -0.86 ms | 🟢 -0.29% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:restore | 214.58 / 307.58 ms | 209.97 / 263.88 ms | -4.61 ms | 🟢 -2.15% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:edit | 289.05 / 299.43 ms | 291.67 / 322.73 ms | 2.62 ms | 0.91% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:restore | 208.76 / 277.24 ms | 209.79 / 215.51 ms | 1.03 ms | 0.49% | 20 | 未执行 | ✅ passed |
| auto-build:1:manual:first | 1202.84 / 1225.91 ms | 1097.30 / 1150.34 ms | -105.54 ms | 🟢 -8.77% | 7 | 未执行 | ✅ passed |
| auto-build:1:manual:repeat | 926.20 / 964.34 ms | 886.10 / 1054.84 ms | -40.11 ms | 🟢 -4.33% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:edit | 398.21 / 468.71 ms | 355.54 / 425.06 ms | -42.67 ms | 🟢 -10.72% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:restore | 226.85 / 296.39 ms | 201.23 / 289.40 ms | -25.62 ms | 🟢 -11.29% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:edit | 238.57 / 289.27 ms | 230.46 / 265.09 ms | -8.12 ms | 🟢 -3.40% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:restore | 221.75 / 295.30 ms | 252.83 / 276.43 ms | 31.08 ms | 🔴 14.01% | 20 | 🔴 -9.77% | 🔴 unstable |
| auto-build:1:automatic:first | 943.67 / 963.87 ms | 889.77 / 910.50 ms | -53.89 ms | 🟢 -5.71% | 7 | 未执行 | ✅ passed |
| auto-build:1:automatic:repeat | 932.07 / 968.08 ms | 894.46 / 912.84 ms | -37.61 ms | 🟢 -4.04% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:edit | 390.34 / 480.44 ms | 375.51 / 455.37 ms | -14.83 ms | 🟢 -3.80% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:restore | 270.75 / 296.55 ms | 264.22 / 281.77 ms | -6.53 ms | 🟢 -2.41% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:edit | 224.59 / 266.92 ms | 216.34 / 263.19 ms | -8.25 ms | 🟢 -3.67% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:restore | 242.01 / 295.34 ms | 153.93 / 262.45 ms | -88.08 ms | 🟢 -36.40% | 20 | 未执行 | ✅ passed |
| auto-build:20:manual:first | 932.08 / 953.43 ms | 900.05 / 906.64 ms | -32.03 ms | 🟢 -3.44% | 7 | 未执行 | ✅ passed |
| auto-build:20:manual:repeat | 925.34 / 927.50 ms | 895.80 / 966.11 ms | -29.54 ms | 🟢 -3.19% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:edit | 467.95 / 482.44 ms | 447.35 / 526.25 ms | -20.60 ms | 🟢 -4.40% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:restore | 287.36 / 319.32 ms | 270.07 / 295.00 ms | -17.29 ms | 🟢 -6.02% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:edit | 225.74 / 244.62 ms | 211.47 / 235.81 ms | -14.27 ms | 🟢 -6.32% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:restore | 230.06 / 298.83 ms | 249.13 / 285.71 ms | 19.07 ms | 🔴 8.29% | 20 | 🔴 -13.14% | 🔴 unstable |
| auto-build:20:automatic:first | 941.50 / 1023.83 ms | 903.04 / 1010.27 ms | -38.47 ms | 🟢 -4.09% | 7 | 未执行 | ✅ passed |
| auto-build:20:automatic:repeat | 933.97 / 1012.22 ms | 900.57 / 911.06 ms | -33.40 ms | 🟢 -3.58% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:edit | 483.32 / 521.94 ms | 448.58 / 504.35 ms | -34.74 ms | 🟢 -7.19% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:restore | 227.29 / 245.66 ms | 240.62 / 253.17 ms | 13.32 ms | 🔴 5.86% | 20 | 🔴 1.15% | 🔴 unstable |
| auto-hmr:20:automatic:repeat:edit | 215.58 / 272.03 ms | 241.04 / 293.09 ms | 25.46 ms | 🔴 11.81% | 20 | 🔴 1.16% | 🔴 unstable |
| auto-hmr:20:automatic:repeat:restore | 258.23 / 295.25 ms | 191.19 / 272.57 ms | -67.03 ms | 🟢 -25.96% | 20 | 未执行 | ✅ passed |
| auto-build:50:manual:first | 924.91 / 939.59 ms | 897.79 / 997.37 ms | -27.12 ms | 🟢 -2.93% | 7 | 未执行 | ✅ passed |
| auto-build:50:manual:repeat | 923.48 / 1023.78 ms | 899.68 / 934.17 ms | -23.80 ms | 🟢 -2.58% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:edit | 482.18 / 538.05 ms | 478.93 / 609.49 ms | -3.26 ms | 🟢 -0.68% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:restore | 294.81 / 332.11 ms | 287.00 / 307.77 ms | -7.81 ms | 🟢 -2.65% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:repeat:edit | 223.15 / 340.04 ms | 236.60 / 331.22 ms | 13.45 ms | 🔴 6.03% | 20 | 🔴 -1.69% | 🔴 unstable |
| auto-hmr:50:manual:repeat:restore | 239.66 / 348.04 ms | 211.35 / 329.18 ms | -28.31 ms | 🟢 -11.81% | 20 | 未执行 | ✅ passed |
| auto-build:50:automatic:first | 948.16 / 1124.62 ms | 911.03 / 1022.73 ms | -37.13 ms | 🟢 -3.92% | 7 | 未执行 | ✅ passed |
| auto-build:50:automatic:repeat | 931.15 / 963.10 ms | 905.97 / 951.00 ms | -25.18 ms | 🟢 -2.70% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:edit | 533.86 / 642.41 ms | 476.26 / 556.12 ms | -57.59 ms | 🟢 -10.79% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:restore | 223.37 / 249.91 ms | 219.39 / 235.17 ms | -3.98 ms | 🟢 -1.78% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:edit | 182.61 / 248.20 ms | 194.71 / 232.46 ms | 12.10 ms | 🔴 6.62% | 20 | 🔴 -4.65% | 🔴 unstable |
| auto-hmr:50:automatic:repeat:restore | 238.32 / 303.63 ms | 235.70 / 284.72 ms | -2.62 ms | 🟢 -1.10% | 20 | 未执行 | ✅ passed |
| auto-build:69:manual:first | 929.36 / 968.45 ms | 903.97 / 1057.35 ms | -25.40 ms | 🟢 -2.73% | 7 | 未执行 | ✅ passed |
| auto-build:69:manual:repeat | 924.37 / 1012.23 ms | 899.76 / 947.65 ms | -24.61 ms | 🟢 -2.66% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:edit | 512.81 / 565.31 ms | 533.84 / 572.66 ms | 21.03 ms | 4.10% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:restore | 294.67 / 306.87 ms | 295.37 / 311.23 ms | 0.70 ms | 0.24% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:edit | 223.27 / 236.72 ms | 210.01 / 236.74 ms | -13.26 ms | 🟢 -5.94% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:restore | 238.79 / 345.36 ms | 225.72 / 336.59 ms | -13.07 ms | 🟢 -5.47% | 20 | 未执行 | ✅ passed |
| auto-build:69:automatic:first | 951.00 / 1053.23 ms | 922.23 / 946.78 ms | -28.77 ms | 🟢 -3.03% | 7 | 未执行 | ✅ passed |
| auto-build:69:automatic:repeat | 940.02 / 968.99 ms | 902.79 / 919.47 ms | -37.23 ms | 🟢 -3.96% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:edit | 549.22 / 602.89 ms | 546.35 / 583.54 ms | -2.88 ms | 🟢 -0.52% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:restore | 228.82 / 284.66 ms | 223.09 / 236.85 ms | -5.73 ms | 🟢 -2.51% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:edit | 230.59 / 268.03 ms | 228.48 / 249.05 ms | -2.11 ms | 🟢 -0.92% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:restore | 206.50 / 303.97 ms | 188.81 / 294.65 ms | -17.69 ms | 🟢 -8.57% | 20 | 未执行 | ✅ passed |
