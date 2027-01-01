# 分场景门禁

单位为毫秒。每行按同场景两侧中位数判断，变化大于 5% 时追加一次等量确认。

| 场景 | 基线 P50 / P95 | 当前 P50 / P95 | P50 增量 | 变化 | 样本对 | 复核变化 | 结论 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| build:weapp-vite-tailwindcss-tdesign-template:first | 4174.13 / 4844.79 ms | 4247.86 / 4632.47 ms | 73.72 ms | 1.77% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-tailwindcss-tdesign-template:repeat | 4197.84 / 4311.97 ms | 3921.44 / 4039.67 ms | -276.39 ms | 🟢 -6.58% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 319.66 / 366.43 ms | 316.81 / 374.97 ms | -2.85 ms | 🟢 -0.89% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 298.19 / 319.64 ms | 291.48 / 313.24 ms | -6.71 ms | 🟢 -2.25% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 276.49 / 379.39 ms | 272.53 / 379.55 ms | -3.96 ms | 🟢 -1.43% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 320.35 / 343.03 ms | 320.84 / 332.80 ms | 0.49 ms | 0.15% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 405.01 / 428.71 ms | 405.75 / 433.01 ms | 0.74 ms | 0.18% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 339.76 / 419.20 ms | 337.62 / 365.43 ms | -2.14 ms | 🟢 -0.63% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 310.11 / 402.75 ms | 310.40 / 404.33 ms | 0.29 ms | 0.09% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 361.40 / 391.36 ms | 355.92 / 364.82 ms | -5.48 ms | 🟢 -1.52% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 314.51 / 378.37 ms | 315.19 / 407.57 ms | 0.68 ms | 0.22% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 348.34 / 369.99 ms | 349.92 / 365.63 ms | 1.57 ms | 0.45% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 320.61 / 412.15 ms | 324.78 / 410.64 ms | 4.17 ms | 1.30% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 348.86 / 355.16 ms | 347.87 / 354.13 ms | -0.99 ms | 🟢 -0.28% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 271.77 / 376.25 ms | 263.92 / 380.77 ms | -7.84 ms | 🟢 -2.89% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 316.77 / 326.26 ms | 317.37 / 337.84 ms | 0.60 ms | 0.19% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 274.01 / 293.18 ms | 281.38 / 330.00 ms | 7.37 ms | 2.69% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 318.42 / 326.90 ms | 307.14 / 324.37 ms | -11.27 ms | 🟢 -3.54% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:edit | 774.07 / 831.07 ms | 771.56 / 804.31 ms | -2.50 ms | 🟢 -0.32% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:first:restore | 407.01 / 436.18 ms | 393.41 / 435.07 ms | -13.60 ms | 🟢 -3.34% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:edit | 346.08 / 356.85 ms | 338.80 / 357.55 ms | -7.28 ms | 🟢 -2.10% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:app-json:repeat:restore | 271.87 / 296.07 ms | 280.77 / 300.35 ms | 8.90 ms | 3.27% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:edit | 402.72 / 418.22 ms | 402.05 / 425.46 ms | -0.67 ms | 🟢 -0.17% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:first:restore | 345.19 / 356.79 ms | 343.64 / 388.78 ms | -1.55 ms | 🟢 -0.45% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:edit | 303.64 / 423.54 ms | 393.26 / 415.10 ms | 89.62 ms | 🔴 29.52% | 20 | 🔴 9.23% | 🔴 regression |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-script:repeat:restore | 340.07 / 389.34 ms | 341.54 / 346.64 ms | 1.46 ms | 0.43% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:edit | 307.52 / 408.25 ms | 396.26 / 432.71 ms | 88.73 ms | 🔴 28.85% | 20 | 🔴 2.28% | 🔴 unstable |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:first:restore | 344.41 / 352.57 ms | 347.33 / 352.43 ms | 2.91 ms | 0.85% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:edit | 410.03 / 430.55 ms | 407.33 / 429.70 ms | -2.70 ms | 🟢 -0.66% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-template:repeat:restore | 343.39 / 352.46 ms | 341.32 / 353.61 ms | -2.07 ms | 🟢 -0.60% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:edit | 367.59 / 384.52 ms | 375.85 / 386.07 ms | 8.26 ms | 2.25% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:first:restore | 301.52 / 327.47 ms | 298.88 / 317.08 ms | -2.64 ms | 🟢 -0.87% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:edit | 275.25 / 383.52 ms | 324.25 / 382.91 ms | 48.99 ms | 🔴 17.80% | 20 | 🔴 -0.19% | 🔴 unstable |
| hmr:stateful-experimental:weapp-vite-tailwindcss-tdesign-template:native-page-style:repeat:restore | 300.36 / 345.58 ms | 298.21 / 312.69 ms | -2.15 ms | 🟢 -0.71% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-template:first | 1177.16 / 1237.59 ms | 1116.65 / 1160.67 ms | -60.51 ms | 🟢 -5.14% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-template:repeat | 1152.99 / 1207.46 ms | 1113.40 / 1221.66 ms | -39.59 ms | 🟢 -3.43% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:edit | 294.75 / 318.99 ms | 297.84 / 326.57 ms | 3.09 ms | 1.05% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:first:restore | 216.63 / 231.43 ms | 212.91 / 325.07 ms | -3.72 ms | 🟢 -1.72% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:edit | 296.62 / 301.60 ms | 296.76 / 300.32 ms | 0.14 ms | 0.05% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:app-json:repeat:restore | 212.19 / 217.28 ms | 214.50 / 231.96 ms | 2.30 ms | 1.08% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:edit | 273.33 / 296.22 ms | 273.59 / 293.30 ms | 0.25 ms | 0.09% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:first:restore | 213.86 / 222.94 ms | 214.27 / 218.15 ms | 0.41 ms | 0.19% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:edit | 302.04 / 313.78 ms | 300.99 / 315.65 ms | -1.05 ms | 🟢 -0.35% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-script:repeat:restore | 212.31 / 220.23 ms | 210.82 / 234.43 ms | -1.49 ms | 🟢 -0.70% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:edit | 299.17 / 319.58 ms | 294.68 / 320.04 ms | -4.49 ms | 🟢 -1.50% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:first:restore | 213.63 / 291.41 ms | 215.22 / 230.92 ms | 1.59 ms | 0.74% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:edit | 295.72 / 304.50 ms | 297.06 / 317.88 ms | 1.34 ms | 0.45% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-template:repeat:restore | 214.52 / 268.49 ms | 210.57 / 221.36 ms | -3.95 ms | 🟢 -1.84% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:edit | 298.61 / 308.02 ms | 298.36 / 309.76 ms | -0.24 ms | 🟢 -0.08% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:first:restore | 212.58 / 219.44 ms | 214.36 / 218.57 ms | 1.78 ms | 0.84% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:edit | 301.67 / 315.55 ms | 299.52 / 305.53 ms | -2.15 ms | 🟢 -0.71% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-template:native-page-style:repeat:restore | 206.94 / 218.24 ms | 213.96 / 234.93 ms | 7.02 ms | 3.39% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:edit | 356.52 / 450.28 ms | 320.90 / 395.40 ms | -35.62 ms | 🟢 -9.99% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:first:restore | 347.62 / 382.25 ms | 329.47 / 378.02 ms | -18.16 ms | 🟢 -5.22% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:edit | 256.47 / 297.84 ms | 254.82 / 286.84 ms | -1.65 ms | 🟢 -0.64% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:app-json:repeat:restore | 213.89 / 325.00 ms | 210.03 / 317.87 ms | -3.86 ms | 🟢 -1.80% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:edit | 294.27 / 320.54 ms | 271.47 / 313.47 ms | -22.80 ms | 🟢 -7.75% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:first:restore | 212.91 / 274.02 ms | 211.31 / 231.24 ms | -1.60 ms | 🟢 -0.75% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:edit | 296.70 / 312.74 ms | 301.43 / 309.08 ms | 4.73 ms | 1.60% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-script:repeat:restore | 213.69 / 218.70 ms | 210.84 / 218.34 ms | -2.85 ms | 🟢 -1.33% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:edit | 303.76 / 326.77 ms | 302.38 / 323.77 ms | -1.39 ms | 🟢 -0.46% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:first:restore | 213.30 / 217.22 ms | 210.66 / 233.73 ms | -2.64 ms | 🟢 -1.24% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:edit | 296.73 / 308.87 ms | 297.93 / 318.50 ms | 1.20 ms | 0.40% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-template:repeat:restore | 207.23 / 215.82 ms | 210.83 / 294.89 ms | 3.60 ms | 1.74% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:edit | 298.20 / 319.21 ms | 298.47 / 303.94 ms | 0.27 ms | 0.09% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:first:restore | 211.14 / 219.53 ms | 210.60 / 219.38 ms | -0.53 ms | 🟢 -0.25% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:edit | 301.48 / 324.44 ms | 299.47 / 314.64 ms | -2.01 ms | 🟢 -0.67% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-template:native-page-style:repeat:restore | 207.45 / 217.88 ms | 206.07 / 216.56 ms | -1.38 ms | 🟢 -0.66% | 20 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:first | 1152.66 / 1167.68 ms | 1153.69 / 1169.62 ms | 1.03 ms | 0.09% | 7 | 未执行 | ✅ passed |
| build:weapp-vite-wevu-template:repeat | 1156.11 / 1180.66 ms | 1148.27 / 1215.87 ms | -7.84 ms | 🟢 -0.68% | 7 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:edit | 284.67 / 338.42 ms | 287.65 / 324.20 ms | 2.97 ms | 1.04% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:first:restore | 213.55 / 303.53 ms | 202.97 / 290.80 ms | -10.58 ms | 🟢 -4.96% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:edit | 291.02 / 306.95 ms | 283.08 / 307.55 ms | -7.94 ms | 🟢 -2.73% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-script:repeat:restore | 214.89 / 315.00 ms | 203.20 / 216.78 ms | -11.69 ms | 🟢 -5.44% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:edit | 286.68 / 297.54 ms | 293.06 / 321.92 ms | 6.38 ms | 2.22% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:first:restore | 212.62 / 242.27 ms | 204.11 / 214.30 ms | -8.51 ms | 🟢 -4.00% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:edit | 297.84 / 307.74 ms | 299.59 / 306.12 ms | 1.76 ms | 0.59% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-style:repeat:restore | 210.60 / 216.29 ms | 212.83 / 216.54 ms | 2.23 ms | 1.06% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:edit | 296.44 / 309.47 ms | 298.95 / 303.08 ms | 2.51 ms | 0.85% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:first:restore | 208.57 / 216.11 ms | 206.80 / 213.46 ms | -1.77 ms | 🟢 -0.85% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:edit | 294.37 / 301.20 ms | 298.32 / 311.02 ms | 3.95 ms | 1.34% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:vue-page-template:repeat:restore | 207.45 / 217.38 ms | 206.35 / 215.71 ms | -1.09 ms | 🟢 -0.53% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:edit | 297.80 / 315.45 ms | 297.52 / 311.40 ms | -0.28 ms | 🟢 -0.09% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:first:restore | 211.70 / 217.86 ms | 214.08 / 241.01 ms | 2.38 ms | 1.12% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:edit | 294.85 / 307.00 ms | 296.42 / 312.69 ms | 1.57 ms | 0.53% | 20 | 未执行 | ✅ passed |
| hmr:classic:weapp-vite-wevu-template:json-sitemap:repeat:restore | 213.31 / 216.35 ms | 214.45 / 218.65 ms | 1.14 ms | 0.53% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:edit | 608.95 / 713.72 ms | 627.54 / 705.54 ms | 18.58 ms | 3.05% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:first:restore | 608.55 / 650.47 ms | 583.02 / 620.81 ms | -25.53 ms | 🟢 -4.19% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:edit | 605.66 / 633.46 ms | 595.43 / 625.92 ms | -10.23 ms | 🟢 -1.69% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-script:repeat:restore | 525.49 / 605.07 ms | 510.37 / 593.53 ms | -15.12 ms | 🟢 -2.88% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:edit | 888.81 / 941.77 ms | 825.09 / 908.74 ms | -63.72 ms | 🟢 -7.17% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:first:restore | 325.50 / 382.12 ms | 329.04 / 384.04 ms | 3.54 ms | 1.09% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:edit | 250.04 / 275.79 ms | 271.76 / 291.54 ms | 21.71 ms | 🔴 8.68% | 20 | 🔴 0.50% | 🔴 unstable |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-style:repeat:restore | 260.00 / 345.55 ms | 213.71 / 325.61 ms | -46.29 ms | 🟢 -17.80% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:edit | 294.41 / 300.32 ms | 292.78 / 302.95 ms | -1.63 ms | 🟢 -0.55% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:first:restore | 207.19 / 241.18 ms | 189.17 / 251.55 ms | -18.02 ms | 🟢 -8.70% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:edit | 296.60 / 312.07 ms | 298.82 / 319.80 ms | 2.22 ms | 0.75% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:vue-page-template:repeat:restore | 206.05 / 226.13 ms | 191.56 / 211.06 ms | -14.50 ms | 🟢 -7.04% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:edit | 295.20 / 377.84 ms | 295.70 / 302.03 ms | 0.50 ms | 0.17% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:first:restore | 214.69 / 302.16 ms | 214.24 / 217.09 ms | -0.45 ms | 🟢 -0.21% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:edit | 296.78 / 322.37 ms | 294.82 / 326.52 ms | -1.96 ms | 🟢 -0.66% | 20 | 未执行 | ✅ passed |
| hmr:stateful-experimental:weapp-vite-wevu-template:json-sitemap:repeat:restore | 207.49 / 242.91 ms | 208.10 / 241.20 ms | 0.61 ms | 0.30% | 20 | 未执行 | ✅ passed |
| auto-build:1:manual:first | 924.20 / 1187.39 ms | 1085.94 / 1150.59 ms | 161.74 ms | 🔴 17.50% | 7 | 🔴 -2.23% | 🔴 unstable |
| auto-build:1:manual:repeat | 919.76 / 1013.27 ms | 881.93 / 960.42 ms | -37.82 ms | 🟢 -4.11% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:edit | 398.31 / 462.05 ms | 359.25 / 401.66 ms | -39.06 ms | 🟢 -9.81% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:first:restore | 216.55 / 272.43 ms | 201.58 / 216.99 ms | -14.97 ms | 🟢 -6.91% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:manual:repeat:edit | 217.11 / 278.26 ms | 248.88 / 263.93 ms | 31.77 ms | 🔴 14.63% | 20 | 🔴 2.35% | 🔴 unstable |
| auto-hmr:1:manual:repeat:restore | 224.17 / 278.17 ms | 191.09 / 268.25 ms | -33.08 ms | 🟢 -14.76% | 20 | 未执行 | ✅ passed |
| auto-build:1:automatic:first | 934.21 / 954.13 ms | 892.61 / 994.70 ms | -41.60 ms | 🟢 -4.45% | 7 | 未执行 | ✅ passed |
| auto-build:1:automatic:repeat | 932.71 / 987.22 ms | 890.14 / 901.74 ms | -42.57 ms | 🟢 -4.56% | 7 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:edit | 377.36 / 418.98 ms | 364.02 / 449.58 ms | -13.35 ms | 🟢 -3.54% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:first:restore | 274.56 / 295.47 ms | 259.75 / 284.16 ms | -14.81 ms | 🟢 -5.39% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:edit | 202.02 / 269.59 ms | 192.74 / 265.80 ms | -9.28 ms | 🟢 -4.60% | 20 | 未执行 | ✅ passed |
| auto-hmr:1:automatic:repeat:restore | 156.63 / 302.11 ms | 154.85 / 264.53 ms | -1.78 ms | 🟢 -1.14% | 20 | 未执行 | ✅ passed |
| auto-build:20:manual:first | 925.36 / 978.22 ms | 886.60 / 904.11 ms | -38.76 ms | 🟢 -4.19% | 7 | 未执行 | ✅ passed |
| auto-build:20:manual:repeat | 915.41 / 934.06 ms | 889.26 / 955.04 ms | -26.15 ms | 🟢 -2.86% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:edit | 441.05 / 491.08 ms | 437.55 / 470.32 ms | -3.49 ms | 🟢 -0.79% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:first:restore | 282.53 / 301.97 ms | 238.20 / 287.89 ms | -44.33 ms | 🟢 -15.69% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:manual:repeat:edit | 196.15 / 238.08 ms | 206.85 / 240.80 ms | 10.70 ms | 🔴 5.46% | 20 | 🔴 -12.44% | 🔴 unstable |
| auto-hmr:20:manual:repeat:restore | 233.10 / 303.14 ms | 164.86 / 257.68 ms | -68.24 ms | 🟢 -29.27% | 20 | 未执行 | ✅ passed |
| auto-build:20:automatic:first | 938.00 / 998.97 ms | 894.58 / 935.74 ms | -43.42 ms | 🟢 -4.63% | 7 | 未执行 | ✅ passed |
| auto-build:20:automatic:repeat | 921.67 / 945.10 ms | 898.91 / 916.92 ms | -22.76 ms | 🟢 -2.47% | 7 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:edit | 442.45 / 499.67 ms | 427.76 / 492.93 ms | -14.69 ms | 🟢 -3.32% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:first:restore | 242.23 / 262.49 ms | 238.79 / 272.95 ms | -3.44 ms | 🟢 -1.42% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:edit | 251.75 / 264.35 ms | 194.26 / 261.90 ms | -57.49 ms | 🟢 -22.84% | 20 | 未执行 | ✅ passed |
| auto-hmr:20:automatic:repeat:restore | 251.63 / 305.23 ms | 252.45 / 268.80 ms | 0.82 ms | 0.32% | 20 | 未执行 | ✅ passed |
| auto-build:50:manual:first | 923.23 / 960.36 ms | 891.29 / 948.89 ms | -31.93 ms | 🟢 -3.46% | 7 | 未执行 | ✅ passed |
| auto-build:50:manual:repeat | 915.93 / 951.74 ms | 885.23 / 911.04 ms | -30.70 ms | 🟢 -3.35% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:edit | 505.47 / 540.58 ms | 469.47 / 526.04 ms | -36.00 ms | 🟢 -7.12% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:first:restore | 294.50 / 318.67 ms | 286.23 / 307.01 ms | -8.28 ms | 🟢 -2.81% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:repeat:edit | 221.10 / 265.47 ms | 194.47 / 235.34 ms | -26.63 ms | 🟢 -12.05% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:manual:repeat:restore | 207.57 / 332.52 ms | 224.71 / 326.35 ms | 17.15 ms | 🔴 8.26% | 20 | 🔴 10.60% | 🔴 regression |
| auto-build:50:automatic:first | 939.28 / 961.28 ms | 910.74 / 926.66 ms | -28.54 ms | 🟢 -3.04% | 7 | 未执行 | ✅ passed |
| auto-build:50:automatic:repeat | 925.69 / 1015.14 ms | 904.57 / 931.91 ms | -21.11 ms | 🟢 -2.28% | 7 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:edit | 520.79 / 579.30 ms | 466.43 / 545.90 ms | -54.36 ms | 🟢 -10.44% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:first:restore | 224.68 / 263.03 ms | 213.85 / 234.28 ms | -10.82 ms | 🟢 -4.82% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:edit | 222.05 / 259.25 ms | 214.18 / 238.46 ms | -7.86 ms | 🟢 -3.54% | 20 | 未执行 | ✅ passed |
| auto-hmr:50:automatic:repeat:restore | 164.76 / 293.56 ms | 234.76 / 270.06 ms | 70.01 ms | 🔴 42.49% | 20 | 🔴 -2.68% | 🔴 unstable |
| auto-build:69:manual:first | 930.87 / 946.79 ms | 893.08 / 912.56 ms | -37.80 ms | 🟢 -4.06% | 7 | 未执行 | ✅ passed |
| auto-build:69:manual:repeat | 917.03 / 1014.58 ms | 887.76 / 940.29 ms | -29.27 ms | 🟢 -3.19% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:edit | 528.29 / 558.77 ms | 500.57 / 538.66 ms | -27.72 ms | 🟢 -5.25% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:first:restore | 290.94 / 327.94 ms | 294.13 / 311.09 ms | 3.19 ms | 1.09% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:edit | 221.02 / 241.12 ms | 224.35 / 247.47 ms | 3.32 ms | 1.50% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:manual:repeat:restore | 229.43 / 347.49 ms | 232.41 / 339.01 ms | 2.98 ms | 1.30% | 20 | 未执行 | ✅ passed |
| auto-build:69:automatic:first | 940.33 / 975.30 ms | 901.60 / 918.14 ms | -38.74 ms | 🟢 -4.12% | 7 | 未执行 | ✅ passed |
| auto-build:69:automatic:repeat | 940.83 / 948.16 ms | 907.12 / 938.94 ms | -33.70 ms | 🟢 -3.58% | 7 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:edit | 576.89 / 635.76 ms | 526.40 / 588.15 ms | -50.50 ms | 🟢 -8.75% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:first:restore | 225.55 / 261.71 ms | 218.35 / 232.77 ms | -7.20 ms | 🟢 -3.19% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:edit | 227.70 / 245.25 ms | 179.76 / 248.26 ms | -47.94 ms | 🟢 -21.05% | 20 | 未执行 | ✅ passed |
| auto-hmr:69:automatic:repeat:restore | 225.85 / 299.47 ms | 160.24 / 291.89 ms | -65.61 ms | 🟢 -29.05% | 20 | 未执行 | ✅ passed |
