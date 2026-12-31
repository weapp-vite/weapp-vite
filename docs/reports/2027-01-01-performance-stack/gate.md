# 分场景门禁

单位为毫秒。每行按同场景两侧中位数判断，变化大于 5% 时追加一次等量确认。

| 场景 | 基线 P50 / P95 | 当前 P50 / P95 | P50 增量 | 变化 | 样本对 | 复核变化 | 结论 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| build:weapp-vite-tailwindcss-tdesign-template:first | 3747.83 / 4368.08 ms | 3911.64 / 4215.21 ms | 163.81 ms | 4.37% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-tailwindcss-tdesign-template:repeat | 3756.82 / 3778.76 ms | 3757.38 / 3820.25 ms | 0.55 ms | 0.01% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 282.79 / 349.07 ms | 321.03 / 352.69 ms | 38.24 ms | 🔴 13.52% | 20 | 🔴 16.47% | 🔴 regression |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 300.14 / 321.30 ms | 298.45 / 322.60 ms | -1.69 ms | 🟢 -0.56% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 306.12 / 320.99 ms | 302.15 / 318.62 ms | -3.97 ms | 🟢 -1.30% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 312.33 / 321.90 ms | 299.70 / 319.84 ms | -12.63 ms | 🟢 -4.04% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 307.01 / 394.98 ms | 310.17 / 402.92 ms | 3.16 ms | 1.03% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 343.26 / 355.37 ms | 337.13 / 356.80 ms | -6.13 ms | 🟢 -1.79% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 308.80 / 412.30 ms | 320.68 / 404.01 ms | 11.88 ms | 3.85% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 343.92 / 353.73 ms | 344.79 / 350.15 ms | 0.86 ms | 0.25% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 317.33 / 411.28 ms | 316.08 / 410.22 ms | -1.25 ms | 🟢 -0.39% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 349.77 / 353.71 ms | 345.33 / 351.29 ms | -4.44 ms | 🟢 -1.27% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 311.71 / 324.10 ms | 302.59 / 409.96 ms | -9.12 ms | 🟢 -2.93% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 327.07 / 350.67 ms | 325.61 / 354.32 ms | -1.46 ms | 🟢 -0.45% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 262.91 / 381.14 ms | 263.96 / 360.76 ms | 1.05 ms | 0.40% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 298.88 / 305.29 ms | 299.34 / 319.01 ms | 0.46 ms | 0.15% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 303.73 / 328.41 ms | 322.32 / 329.27 ms | 18.58 ms | 🔴 6.12% | 20 | 🔴 -2.67% | 🔴 unstable |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 300.07 / 319.52 ms | 299.37 / 314.08 ms | -0.71 ms | 🟢 -0.24% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 752.99 / 773.01 ms | 729.97 / 769.75 ms | -23.02 ms | 🟢 -3.06% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 339.66 / 409.42 ms | 341.03 / 409.89 ms | 1.37 ms | 0.40% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 382.03 / 405.42 ms | 379.88 / 403.25 ms | -2.15 ms | 🟢 -0.56% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 271.45 / 285.93 ms | 271.74 / 289.17 ms | 0.29 ms | 0.11% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 308.49 / 384.17 ms | 309.62 / 395.43 ms | 1.13 ms | 0.37% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 338.06 / 340.33 ms | 336.60 / 340.70 ms | -1.46 ms | 🟢 -0.43% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 290.26 / 303.72 ms | 289.82 / 391.93 ms | -0.44 ms | 🟢 -0.15% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 335.19 / 342.56 ms | 333.71 / 336.61 ms | -1.47 ms | 🟢 -0.44% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 299.39 / 393.04 ms | 297.92 / 301.61 ms | -1.47 ms | 🟢 -0.49% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 326.72 / 342.78 ms | 325.19 / 341.71 ms | -1.53 ms | 🟢 -0.47% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 396.66 / 413.50 ms | 346.36 / 414.62 ms | -50.31 ms | 🟢 -12.68% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 333.82 / 348.24 ms | 330.11 / 344.09 ms | -3.71 ms | 🟢 -1.11% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 377.79 / 385.02 ms | 365.62 / 381.12 ms | -12.17 ms | 🟢 -3.22% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 296.30 / 301.13 ms | 294.53 / 302.16 ms | -1.77 ms | 🟢 -0.60% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 323.15 / 330.65 ms | 321.67 / 327.96 ms | -1.48 ms | 🟢 -0.46% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 296.09 / 300.10 ms | 295.94 / 299.35 ms | -0.16 ms | 🟢 -0.05% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-template:first | 1048.19 / 1071.34 ms | 1054.31 / 1064.11 ms | 6.12 ms | 0.58% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-template:repeat | 1047.83 / 1061.58 ms | 1046.27 / 1057.06 ms | -1.56 ms | 🟢 -0.15% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:edit | 262.49 / 299.01 ms | 270.66 / 310.96 ms | 8.16 ms | 3.11% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:restore | 216.64 / 229.69 ms | 215.52 / 221.36 ms | -1.12 ms | 🟢 -0.52% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:edit | 305.12 / 325.43 ms | 319.86 / 327.42 ms | 14.74 ms | 4.83% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:restore | 189.12 / 211.12 ms | 189.75 / 204.40 ms | 0.63 ms | 0.34% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:edit | 283.89 / 302.12 ms | 276.14 / 300.14 ms | -7.75 ms | 🟢 -2.73% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:restore | 198.99 / 216.74 ms | 202.02 / 217.46 ms | 3.04 ms | 1.53% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:edit | 316.81 / 324.56 ms | 316.15 / 323.54 ms | -0.67 ms | 🟢 -0.21% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:restore | 190.68 / 205.85 ms | 199.01 / 202.61 ms | 8.32 ms | 4.36% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:edit | 326.45 / 332.86 ms | 324.87 / 330.40 ms | -1.58 ms | 🟢 -0.48% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:restore | 190.04 / 206.53 ms | 189.73 / 206.59 ms | -0.31 ms | 🟢 -0.16% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:edit | 323.40 / 329.76 ms | 324.39 / 329.91 ms | 0.99 ms | 0.31% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:restore | 187.29 / 192.04 ms | 188.97 / 191.15 ms | 1.67 ms | 0.89% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:edit | 318.37 / 328.48 ms | 314.15 / 327.14 ms | -4.22 ms | 🟢 -1.33% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:restore | 190.62 / 201.97 ms | 188.49 / 202.22 ms | -2.13 ms | 🟢 -1.12% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:edit | 324.73 / 330.07 ms | 319.80 / 332.55 ms | -4.93 ms | 🟢 -1.52% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:restore | 189.27 / 202.50 ms | 190.83 / 204.73 ms | 1.56 ms | 0.82% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:edit | 306.86 / 337.09 ms | 304.25 / 334.64 ms | -2.62 ms | 🟢 -0.85% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:restore | 274.04 / 353.78 ms | 246.79 / 299.84 ms | -27.25 ms | 🟢 -9.94% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:edit | 288.88 / 304.54 ms | 277.43 / 307.54 ms | -11.45 ms | 🟢 -3.96% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:restore | 307.61 / 323.62 ms | 202.70 / 323.67 ms | -104.91 ms | 🟢 -34.11% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:edit | 291.00 / 319.62 ms | 289.90 / 321.03 ms | -1.10 ms | 🟢 -0.38% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:restore | 199.00 / 210.49 ms | 191.82 / 207.08 ms | -7.17 ms | 🟢 -3.60% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:edit | 319.44 / 331.02 ms | 308.94 / 321.35 ms | -10.50 ms | 🟢 -3.29% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:restore | 191.15 / 197.69 ms | 190.38 / 203.84 ms | -0.77 ms | 🟢 -0.40% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:edit | 324.55 / 332.06 ms | 325.01 / 331.30 ms | 0.46 ms | 0.14% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:restore | 189.14 / 191.55 ms | 189.76 / 201.23 ms | 0.63 ms | 0.33% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:edit | 323.26 / 333.87 ms | 325.35 / 331.12 ms | 2.10 ms | 0.65% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:restore | 188.49 / 190.62 ms | 187.35 / 192.27 ms | -1.13 ms | 🟢 -0.60% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:edit | 315.92 / 322.55 ms | 307.56 / 323.17 ms | -8.36 ms | 🟢 -2.65% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:restore | 189.66 / 212.21 ms | 189.51 / 201.27 ms | -0.16 ms | 🟢 -0.08% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:edit | 314.07 / 328.54 ms | 319.84 / 331.39 ms | 5.77 ms | 1.84% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:restore | 189.20 / 191.04 ms | 189.58 / 201.84 ms | 0.38 ms | 0.20% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:first | 1055.58 / 1065.39 ms | 1081.22 / 1093.30 ms | 25.64 ms | 2.43% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:repeat | 1055.21 / 1059.76 ms | 1076.19 / 1077.26 ms | 20.98 ms | 1.99% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:edit | 221.45 / 300.93 ms | 248.10 / 309.45 ms | 26.65 ms | 🔴 12.04% | 20 | 🔴 7.54% | 🔴 regression |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:restore | 207.70 / 217.10 ms | 202.10 / 311.32 ms | -5.60 ms | 🟢 -2.69% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:edit | 309.08 / 319.68 ms | 305.11 / 317.84 ms | -3.97 ms | 🟢 -1.28% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:restore | 195.66 / 207.05 ms | 186.03 / 194.51 ms | -9.63 ms | 🟢 -4.92% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:edit | 291.23 / 310.76 ms | 313.74 / 328.41 ms | 22.51 ms | 🔴 7.73% | 20 | 🔴 1.99% | 🔴 unstable |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:restore | 191.04 / 219.09 ms | 188.10 / 191.41 ms | -2.94 ms | 🟢 -1.54% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:edit | 307.03 / 335.64 ms | 315.63 / 331.24 ms | 8.60 ms | 2.80% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:restore | 189.07 / 203.64 ms | 188.74 / 212.44 ms | -0.33 ms | 🟢 -0.17% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:edit | 313.91 / 331.80 ms | 320.32 / 326.73 ms | 6.40 ms | 2.04% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:restore | 188.63 / 204.59 ms | 186.52 / 190.62 ms | -2.11 ms | 🟢 -1.12% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:edit | 322.65 / 329.64 ms | 322.78 / 329.99 ms | 0.14 ms | 0.04% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:restore | 187.91 / 201.42 ms | 183.42 / 189.80 ms | -4.50 ms | 🟢 -2.39% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:edit | 322.34 / 331.78 ms | 316.11 / 325.05 ms | -6.23 ms | 🟢 -1.93% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:restore | 188.11 / 189.50 ms | 188.25 / 200.46 ms | 0.14 ms | 0.07% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:edit | 306.09 / 331.05 ms | 304.05 / 326.57 ms | -2.04 ms | 🟢 -0.67% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:restore | 188.49 / 205.72 ms | 188.50 / 189.87 ms | 0.01 ms | 0.00% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:edit | 629.53 / 659.36 ms | 634.04 / 665.51 ms | 4.50 ms | 0.72% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:restore | 497.05 / 623.84 ms | 597.60 / 634.43 ms | 100.55 ms | 🔴 20.23% | 20 | 🔴 -0.39% | 🔴 unstable |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:edit | 561.45 / 594.85 ms | 586.76 / 614.02 ms | 25.31 ms | 4.51% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:restore | 519.53 / 538.98 ms | 504.46 / 538.80 ms | -15.08 ms | 🟢 -2.90% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:edit | 749.16 / 870.63 ms | 796.93 / 829.07 ms | 47.77 ms | 🔴 6.38% | 20 | 🔴 4.70% | 🔴 unstable |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:restore | 326.05 / 380.97 ms | 288.06 / 355.62 ms | -37.99 ms | 🟢 -11.65% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:edit | 269.56 / 295.40 ms | 277.58 / 293.35 ms | 8.02 ms | 2.97% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:restore | 204.04 / 323.17 ms | 191.16 / 315.37 ms | -12.88 ms | 🟢 -6.31% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:edit | 302.05 / 326.44 ms | 300.17 / 321.47 ms | -1.88 ms | 🟢 -0.62% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:restore | 189.00 / 206.83 ms | 187.27 / 203.45 ms | -1.74 ms | 🟢 -0.92% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:edit | 325.81 / 331.85 ms | 319.77 / 330.01 ms | -6.04 ms | 🟢 -1.85% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:restore | 188.80 / 190.19 ms | 184.74 / 188.06 ms | -4.07 ms | 🟢 -2.16% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:edit | 321.23 / 325.45 ms | 317.13 / 323.96 ms | -4.11 ms | 🟢 -1.28% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:restore | 189.04 / 204.02 ms | 188.27 / 212.72 ms | -0.77 ms | 🟢 -0.41% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:edit | 319.13 / 326.21 ms | 311.31 / 324.33 ms | -7.82 ms | 🟢 -2.45% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:restore | 187.72 / 189.68 ms | 188.26 / 207.18 ms | 0.53 ms | 0.28% | 20 | 未执行 | ✅ passed |
| auto-build:1:manual:first | 832.81 / 880.35 ms | 828.40 / 1012.11 ms | -4.42 ms | 🟢 -0.53% | 7 | 未执行 | ✅ passed |
| auto-build:1:manual:repeat | 824.58 / 825.85 ms | 816.02 / 825.90 ms | -8.57 ms | 🟢 -1.04% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:edit | 339.06 / 361.38 ms | 390.71 / 422.38 ms | 51.65 ms | 🔴 15.23% | 20 | 🔴 9.09% | 🔴 regression |
| auto-hmr:1:manual:first:restore | 215.13 / 225.17 ms | 201.71 / 205.21 ms | -13.42 ms | 🟢 -6.24% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:edit | 252.85 / 262.98 ms | 144.56 / 256.11 ms | -108.29 ms | 🟢 -42.83% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:restore | 248.95 / 255.58 ms | 237.68 / 253.76 ms | -11.27 ms | 🟢 -4.53% | 20 | 未执行 | ✅ passed |
| auto-build:1:automatic:first | 842.65 / 845.64 ms | 836.67 / 859.48 ms | -5.98 ms | 🟢 -0.71% | 7 | 未执行 | ✅ passed |
| auto-build:1:automatic:repeat | 833.78 / 847.38 ms | 827.22 / 838.90 ms | -6.56 ms | 🟢 -0.79% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:edit | 355.79 / 372.91 ms | 351.02 / 378.26 ms | -4.77 ms | 🟢 -1.34% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:restore | 187.15 / 286.19 ms | 201.13 / 214.52 ms | 13.97 ms | 🔴 7.47% | 20 | 🔴 -0.39% | 🔴 unstable |
| auto-hmr:1:automatic:repeat:edit | 250.04 / 261.84 ms | 245.51 / 262.71 ms | -4.54 ms | 🟢 -1.81% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:restore | 253.67 / 273.19 ms | 232.49 / 263.68 ms | -21.19 ms | 🟢 -8.35% | 20 | 未执行 | ✅ passed |
| auto-build:20:manual:first | 838.66 / 855.38 ms | 832.27 / 841.33 ms | -6.39 ms | 🟢 -0.76% | 7 | 未执行 | ✅ passed |
| auto-build:20:manual:repeat | 829.21 / 834.47 ms | 823.67 / 835.76 ms | -5.54 ms | 🟢 -0.67% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:edit | 343.19 / 446.76 ms | 402.32 / 437.10 ms | 59.14 ms | 🔴 17.23% | 20 | 🔴 0.72% | 🔴 unstable |
| auto-hmr:20:manual:first:restore | 213.62 / 284.02 ms | 223.51 / 236.76 ms | 9.89 ms | 4.63% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:edit | 259.75 / 265.36 ms | 258.96 / 264.79 ms | -0.78 ms | 🟢 -0.30% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:restore | 154.48 / 282.80 ms | 248.13 / 271.70 ms | 93.65 ms | 🔴 60.63% | 20 | 🔴 37.55% | 🔴 regression |
| auto-build:20:automatic:first | 840.19 / 847.40 ms | 831.23 / 837.40 ms | -8.95 ms | 🟢 -1.07% | 7 | 未执行 | ✅ passed |
| auto-build:20:automatic:repeat | 836.55 / 845.70 ms | 827.08 / 837.54 ms | -9.47 ms | 🟢 -1.13% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:edit | 370.87 / 498.82 ms | 468.63 / 482.10 ms | 97.77 ms | 🔴 26.36% | 20 | 🔴 -2.40% | 🔴 unstable |
| auto-hmr:20:automatic:first:restore | 255.51 / 265.43 ms | 245.65 / 251.64 ms | -9.86 ms | 🟢 -3.86% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:edit | 259.76 / 268.87 ms | 248.91 / 254.07 ms | -10.86 ms | 🟢 -4.18% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:restore | 249.24 / 264.46 ms | 250.30 / 265.16 ms | 1.05 ms | 0.42% | 20 | 未执行 | ✅ passed |
| auto-build:50:manual:first | 830.97 / 841.65 ms | 824.49 / 833.20 ms | -6.48 ms | 🟢 -0.78% | 7 | 未执行 | ✅ passed |
| auto-build:50:manual:repeat | 825.77 / 843.33 ms | 816.02 / 822.06 ms | -9.75 ms | 🟢 -1.18% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:edit | 465.84 / 479.82 ms | 380.55 / 399.58 ms | -85.29 ms | 🟢 -18.31% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:restore | 204.77 / 308.89 ms | 222.36 / 296.90 ms | 17.59 ms | 🔴 8.59% | 20 | 🔴 24.19% | 🔴 regression |
| auto-hmr:50:manual:repeat:edit | 218.43 / 234.94 ms | 163.06 / 229.69 ms | -55.38 ms | 🟢 -25.35% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:repeat:restore | 212.83 / 319.92 ms | 242.03 / 274.54 ms | 29.20 ms | 🔴 13.72% | 20 | 🔴 4.54% | 🔴 unstable |
| auto-build:50:automatic:first | 847.14 / 851.76 ms | 832.55 / 851.76 ms | -14.58 ms | 🟢 -1.72% | 7 | 未执行 | ✅ passed |
| auto-build:50:automatic:repeat | 837.50 / 855.31 ms | 826.90 / 835.10 ms | -10.60 ms | 🟢 -1.27% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:edit | 436.18 / 487.55 ms | 473.25 / 489.78 ms | 37.07 ms | 🔴 8.50% | 20 | 🔴 7.83% | 🔴 regression |
| auto-hmr:50:automatic:first:restore | 215.25 / 239.01 ms | 225.37 / 227.47 ms | 10.12 ms | 4.70% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:edit | 262.31 / 273.78 ms | 253.40 / 261.40 ms | -8.91 ms | 🟢 -3.40% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:restore | 259.51 / 265.00 ms | 256.34 / 264.55 ms | -3.17 ms | 🟢 -1.22% | 20 | 未执行 | ✅ passed |
| auto-build:69:manual:first | 832.75 / 836.34 ms | 827.68 / 831.87 ms | -5.07 ms | 🟢 -0.61% | 7 | 未执行 | ✅ passed |
| auto-build:69:manual:repeat | 825.83 / 835.81 ms | 820.42 / 830.57 ms | -5.41 ms | 🟢 -0.66% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:edit | 402.34 / 414.55 ms | 414.86 / 429.56 ms | 12.52 ms | 3.11% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:restore | 242.34 / 327.01 ms | 175.53 / 306.80 ms | -66.81 ms | 🟢 -27.57% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:edit | 215.36 / 233.40 ms | 221.80 / 239.03 ms | 6.44 ms | 2.99% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:restore | 241.11 / 304.54 ms | 234.88 / 291.06 ms | -6.23 ms | 🟢 -2.58% | 20 | 未执行 | ✅ passed |
| auto-build:69:automatic:first | 852.39 / 876.44 ms | 840.45 / 857.31 ms | -11.93 ms | 🟢 -1.40% | 7 | 未执行 | ✅ passed |
| auto-build:69:automatic:repeat | 840.13 / 858.55 ms | 838.25 / 842.13 ms | -1.88 ms | 🟢 -0.22% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:edit | 516.46 / 559.80 ms | 549.40 / 562.75 ms | 32.94 ms | 🔴 6.38% | 20 | 🔴 6.57% | 🔴 regression |
| auto-hmr:69:automatic:first:restore | 214.38 / 236.87 ms | 223.37 / 233.64 ms | 8.99 ms | 4.19% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:edit | 236.33 / 260.92 ms | 229.29 / 262.79 ms | -7.04 ms | 🟢 -2.98% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:restore | 241.52 / 261.58 ms | 240.66 / 259.74 ms | -0.87 ms | 🟢 -0.36% | 20 | 未执行 | ✅ passed |
