# 工程测量明细

耗时单位为 ms。正值代表变慢。场景名中的 stateful 指请求的 stateful-experimental。原始数据保留实际执行管线。

## 开发启动

启动单列观察，不计入编辑门禁。

| 场景 | 对数 | 基线 P50 | 候选 P50 | 基线 P95 | 候选 P95 | 变化 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| auto:1:automatic | 20 | 2019.69 | 2020.52 | 2022.25 | 2023.02 | +0.04% |
| auto:1:manual | 20 | 2026.55 | 2024.16 | 2227.47 | 2228.17 | -0.12% |
| auto:20:automatic | 20 | 2019.63 | 2020.23 | 2023.68 | 2021.89 | +0.03% |
| auto:20:manual | 20 | 2019.54 | 2020.59 | 2022.00 | 2022.57 | +0.05% |
| auto:50:automatic | 20 | 2020.31 | 2020.78 | 2022.59 | 2221.82 | +0.02% |
| auto:50:manual | 20 | 2018.26 | 2019.38 | 2220.33 | 2218.68 | +0.06% |
| auto:69:automatic | 20 | 2021.44 | 2020.26 | 2223.32 | 2221.07 | -0.06% |
| auto:69:manual | 20 | 2018.35 | 2019.71 | 2019.84 | 2218.97 | +0.07% |
| classic:tdesign | 20 | 3481.99 | 3478.60 | 3691.41 | 3681.67 | -0.10% |
| classic:native | 20 | 1225.31 | 1225.35 | 1427.28 | 1424.83 | +0.00% |
| classic:wevu | 20 | 1307.91 | 1298.67 | 1358.74 | 1498.69 | -0.71% |
| stateful:tdesign | 20 | 4989.08 | 4980.71 | 5197.97 | 5785.53 | -0.17% |
| stateful:native | 20 | 2322.76 | 2321.52 | 2555.23 | 2716.98 | -0.05% |
| stateful:wevu | 20 | 2213.10 | 2201.90 | 2410.20 | 2638.69 | -0.51% |

## 模板构建

| 场景 | 对数 | 基线 P50 | 候选 P50 | 基线 P95 | 候选 P95 | 变化 | 复核变化 | 判定 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| tdesign:first | 7 | 4256.08 | 4105.05 | 4763.38 | 4289.41 | -3.55% | — | passed |
| tdesign:repeat | 7 | 3884.83 | 3853.64 | 4316.53 | 3920.57 | -0.80% | — | passed |
| native:first | 7 | 1088.92 | 1083.24 | 1150.49 | 1122.81 | -0.52% | — | passed |
| native:repeat | 7 | 1066.22 | 1071.97 | 1080.47 | 1084.66 | +0.54% | — | passed |
| retail:first | 7 | 6936.06 | 6990.03 | 7147.42 | 7196.64 | +0.78% | — | passed |
| retail:repeat | 7 | 6675.77 | 6711.48 | 6735.88 | 6816.30 | +0.53% | — | passed |
| wevu:first | 7 | 1085.61 | 1091.87 | 1104.54 | 1232.02 | +0.58% | — | passed |
| wevu:repeat | 7 | 1082.08 | 1082.21 | 1104.51 | 1127.58 | +0.01% | — | passed |

## 经典模式热更新

| 场景 | 对数 | 基线 P50 | 候选 P50 | 基线 P95 | 候选 P95 | 变化 | 复核变化 | 判定 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| tdesign:app-json:first:edit | 20 | 287.91 | 323.05 | 352.83 | 370.61 | +12.20% | +4.08% | unstable |
| tdesign:app-json:first:restore | 20 | 298.95 | 296.34 | 324.42 | 315.76 | -0.87% | — | passed |
| tdesign:app-json:repeat:edit | 20 | 274.16 | 301.83 | 330.21 | 349.86 | +10.09% | -3.09% | unstable |
| tdesign:app-json:repeat:restore | 20 | 318.07 | 298.70 | 326.37 | 333.93 | -6.09% | — | passed |
| tdesign:native-page-script:first:edit | 20 | 314.70 | 317.10 | 388.06 | 397.62 | +0.76% | — | passed |
| tdesign:native-page-script:first:restore | 20 | 357.96 | 354.84 | 368.00 | 362.13 | -0.87% | — | passed |
| tdesign:native-page-script:repeat:edit | 20 | 315.65 | 309.69 | 397.29 | 401.75 | -1.89% | — | passed |
| tdesign:native-page-script:repeat:restore | 20 | 346.97 | 353.71 | 358.83 | 358.96 | +1.94% | — | passed |
| tdesign:native-page-style:first:edit | 20 | 274.19 | 272.30 | 382.57 | 383.63 | -0.69% | — | passed |
| tdesign:native-page-style:first:restore | 20 | 313.38 | 313.58 | 322.47 | 324.52 | +0.06% | — | passed |
| tdesign:native-page-style:repeat:edit | 20 | 309.18 | 319.41 | 336.33 | 332.29 | +3.31% | — | passed |
| tdesign:native-page-style:repeat:restore | 20 | 316.26 | 308.30 | 326.49 | 319.86 | -2.52% | — | passed |
| tdesign:native-page-template:first:edit | 20 | 324.26 | 321.78 | 410.00 | 330.13 | -0.77% | — | passed |
| tdesign:native-page-template:first:restore | 20 | 298.87 | 300.21 | 366.38 | 364.50 | +0.45% | — | passed |
| tdesign:native-page-template:repeat:edit | 20 | 323.21 | 323.36 | 426.16 | 416.87 | +0.05% | — | passed |
| tdesign:native-page-template:repeat:restore | 20 | 293.47 | 296.77 | 351.18 | 350.68 | +1.12% | — | passed |
| native:app-json:first:edit | 20 | 271.68 | 287.31 | 354.53 | 325.07 | +5.75% | -9.65% | unstable |
| native:app-json:first:restore | 20 | 214.00 | 214.70 | 292.08 | 242.41 | +0.32% | — | passed |
| native:app-json:repeat:edit | 20 | 295.11 | 298.26 | 309.69 | 319.38 | +1.07% | — | passed |
| native:app-json:repeat:restore | 20 | 213.21 | 210.51 | 235.35 | 218.64 | -1.27% | — | passed |
| native:native-page-script:first:edit | 20 | 274.78 | 284.84 | 293.40 | 299.72 | +3.66% | — | passed |
| native:native-page-script:first:restore | 20 | 202.80 | 199.86 | 218.09 | 233.84 | -1.45% | — | passed |
| native:native-page-script:repeat:edit | 20 | 320.51 | 318.36 | 326.41 | 325.05 | -0.67% | — | passed |
| native:native-page-script:repeat:restore | 20 | 192.18 | 199.78 | 207.45 | 210.81 | +3.96% | — | passed |
| native:native-page-style:first:edit | 20 | 321.92 | 315.55 | 329.52 | 329.22 | -1.98% | — | passed |
| native:native-page-style:first:restore | 20 | 190.66 | 190.83 | 272.62 | 230.90 | +0.09% | — | passed |
| native:native-page-style:repeat:edit | 20 | 324.62 | 323.34 | 331.08 | 330.64 | -0.39% | — | passed |
| native:native-page-style:repeat:restore | 20 | 190.11 | 191.04 | 191.59 | 229.89 | +0.49% | — | passed |
| native:native-page-template:first:edit | 20 | 324.28 | 324.82 | 331.16 | 333.80 | +0.17% | — | passed |
| native:native-page-template:first:restore | 20 | 190.18 | 190.06 | 205.95 | 212.53 | -0.07% | — | passed |
| native:native-page-template:repeat:edit | 20 | 314.58 | 322.72 | 326.38 | 328.65 | +2.59% | — | passed |
| native:native-page-template:repeat:restore | 20 | 188.53 | 190.74 | 213.13 | 218.28 | +1.17% | — | passed |
| wevu:json-sitemap:first:edit | 20 | 320.88 | 315.64 | 336.73 | 351.49 | -1.63% | — | passed |
| wevu:json-sitemap:first:restore | 20 | 193.97 | 190.37 | 238.63 | 295.62 | -1.86% | — | passed |
| wevu:json-sitemap:repeat:edit | 20 | 304.71 | 304.54 | 345.50 | 336.33 | -0.06% | — | passed |
| wevu:json-sitemap:repeat:restore | 20 | 203.55 | 201.73 | 297.38 | 295.04 | -0.90% | — | passed |
| wevu:vue-page-script:first:edit | 20 | 260.40 | 239.39 | 340.42 | 305.01 | -8.07% | — | passed |
| wevu:vue-page-script:first:restore | 20 | 221.78 | 213.23 | 294.63 | 309.31 | -3.85% | — | passed |
| wevu:vue-page-script:repeat:edit | 20 | 300.39 | 303.96 | 316.22 | 319.62 | +1.19% | — | passed |
| wevu:vue-page-script:repeat:restore | 20 | 196.05 | 195.78 | 213.08 | 212.19 | -0.14% | — | passed |
| wevu:vue-page-style:first:edit | 20 | 301.24 | 302.27 | 321.08 | 307.88 | +0.34% | — | passed |
| wevu:vue-page-style:first:restore | 20 | 190.83 | 190.85 | 207.56 | 298.46 | +0.01% | — | passed |
| wevu:vue-page-style:repeat:edit | 20 | 319.71 | 319.53 | 332.31 | 324.79 | -0.05% | — | passed |
| wevu:vue-page-style:repeat:restore | 20 | 190.36 | 191.16 | 210.65 | 298.47 | +0.42% | — | passed |
| wevu:vue-page-template:first:edit | 20 | 318.06 | 303.15 | 333.63 | 324.43 | -4.69% | — | passed |
| wevu:vue-page-template:first:restore | 20 | 190.61 | 189.13 | 290.56 | 211.40 | -0.78% | — | passed |
| wevu:vue-page-template:repeat:edit | 20 | 312.42 | 325.28 | 346.40 | 343.89 | +4.12% | — | passed |
| wevu:vue-page-template:repeat:restore | 20 | 190.27 | 188.85 | 300.34 | 283.47 | -0.74% | — | passed |

## 请求有状态模式的热更新

| 场景 | 对数 | 基线 P50 | 候选 P50 | 基线 P95 | 候选 P95 | 变化 | 复核变化 | 判定 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| tdesign:app-json:first:edit | 20 | 778.92 | 770.85 | 804.99 | 819.99 | -1.04% | — | passed |
| tdesign:app-json:first:restore | 20 | 393.50 | 391.80 | 431.50 | 433.52 | -0.43% | — | passed |
| tdesign:app-json:repeat:edit | 20 | 371.04 | 372.75 | 418.24 | 400.38 | +0.46% | — | passed |
| tdesign:app-json:repeat:restore | 20 | 285.78 | 286.49 | 379.92 | 390.03 | +0.25% | — | passed |
| tdesign:native-page-script:first:edit | 20 | 378.69 | 390.81 | 400.17 | 433.75 | +3.20% | — | passed |
| tdesign:native-page-script:first:restore | 20 | 340.84 | 308.58 | 356.90 | 347.33 | -9.47% | — | passed |
| tdesign:native-page-script:repeat:edit | 20 | 306.78 | 312.57 | 416.09 | 414.35 | +1.89% | — | passed |
| tdesign:native-page-script:repeat:restore | 20 | 340.55 | 300.47 | 349.53 | 350.92 | -11.77% | — | passed |
| tdesign:native-page-style:first:edit | 20 | 378.49 | 380.53 | 387.81 | 388.59 | +0.54% | — | passed |
| tdesign:native-page-style:first:restore | 20 | 298.35 | 298.60 | 302.20 | 315.60 | +0.08% | — | passed |
| tdesign:native-page-style:repeat:edit | 20 | 298.93 | 299.61 | 389.47 | 367.68 | +0.23% | — | passed |
| tdesign:native-page-style:repeat:restore | 20 | 296.82 | 298.09 | 299.63 | 317.86 | +0.43% | — | passed |
| tdesign:native-page-template:first:edit | 20 | 319.89 | 407.44 | 432.20 | 428.27 | +27.37% | -19.59% | unstable |
| tdesign:native-page-template:first:restore | 20 | 286.86 | 290.13 | 351.65 | 346.70 | +1.14% | — | passed |
| tdesign:native-page-template:repeat:edit | 20 | 304.06 | 303.64 | 413.34 | 428.56 | -0.14% | — | passed |
| tdesign:native-page-template:repeat:restore | 20 | 296.75 | 295.67 | 346.96 | 368.90 | -0.36% | — | passed |
| native:app-json:first:edit | 20 | 335.05 | 313.44 | 398.54 | 405.76 | -6.45% | — | passed |
| native:app-json:first:restore | 20 | 284.90 | 297.78 | 372.36 | 351.37 | +4.52% | — | passed |
| native:app-json:repeat:edit | 20 | 265.89 | 264.75 | 294.33 | 294.74 | -0.43% | — | passed |
| native:app-json:repeat:restore | 20 | 260.48 | 250.30 | 325.92 | 324.41 | -3.91% | — | passed |
| native:native-page-script:first:edit | 20 | 275.63 | 281.52 | 326.52 | 321.94 | +2.14% | — | passed |
| native:native-page-script:first:restore | 20 | 193.57 | 207.45 | 233.88 | 255.14 | +7.17% | +1.38% | unstable |
| native:native-page-script:repeat:edit | 20 | 314.51 | 317.93 | 333.60 | 326.17 | +1.09% | — | passed |
| native:native-page-script:repeat:restore | 20 | 192.30 | 190.98 | 217.47 | 208.43 | -0.68% | — | passed |
| native:native-page-style:first:edit | 20 | 305.91 | 304.64 | 333.83 | 320.49 | -0.41% | — | passed |
| native:native-page-style:first:restore | 20 | 191.35 | 191.21 | 216.14 | 228.54 | -0.07% | — | passed |
| native:native-page-style:repeat:edit | 20 | 320.91 | 325.60 | 331.28 | 332.25 | +1.46% | — | passed |
| native:native-page-style:repeat:restore | 20 | 186.86 | 187.63 | 203.45 | 216.11 | +0.41% | — | passed |
| native:native-page-template:first:edit | 20 | 326.16 | 327.28 | 332.54 | 332.06 | +0.34% | — | passed |
| native:native-page-template:first:restore | 20 | 189.60 | 191.06 | 296.15 | 212.02 | +0.77% | — | passed |
| native:native-page-template:repeat:edit | 20 | 322.94 | 321.04 | 333.92 | 348.84 | -0.59% | — | passed |
| native:native-page-template:repeat:restore | 20 | 190.15 | 191.34 | 204.26 | 300.12 | +0.63% | — | passed |
| wevu:json-sitemap:first:edit | 20 | 309.57 | 300.44 | 327.33 | 325.79 | -2.95% | — | passed |
| wevu:json-sitemap:first:restore | 20 | 191.41 | 204.07 | 293.59 | 278.69 | +6.62% | -0.72% | unstable |
| wevu:json-sitemap:repeat:edit | 20 | 320.38 | 313.25 | 328.18 | 327.05 | -2.23% | — | passed |
| wevu:json-sitemap:repeat:restore | 20 | 189.90 | 191.74 | 213.05 | 212.61 | +0.97% | — | passed |
| wevu:vue-page-script:first:edit | 20 | 601.64 | 592.54 | 697.83 | 721.61 | -1.51% | — | passed |
| wevu:vue-page-script:first:restore | 20 | 593.35 | 610.47 | 648.93 | 651.78 | +2.89% | — | passed |
| wevu:vue-page-script:repeat:edit | 20 | 607.74 | 592.61 | 647.53 | 699.43 | -2.49% | — | passed |
| wevu:vue-page-script:repeat:restore | 20 | 511.18 | 526.09 | 604.51 | 649.50 | +2.92% | — | passed |
| wevu:vue-page-style:first:edit | 20 | 866.86 | 848.90 | 896.42 | 908.25 | -2.07% | — | passed |
| wevu:vue-page-style:first:restore | 20 | 302.05 | 313.20 | 412.90 | 403.49 | +3.69% | — | passed |
| wevu:vue-page-style:repeat:edit | 20 | 268.39 | 270.18 | 343.86 | 354.45 | +0.67% | — | passed |
| wevu:vue-page-style:repeat:restore | 20 | 204.32 | 212.83 | 325.77 | 328.55 | +4.16% | — | passed |
| wevu:vue-page-template:first:edit | 20 | 295.74 | 295.62 | 310.10 | 316.56 | -0.04% | — | passed |
| wevu:vue-page-template:first:restore | 20 | 189.82 | 189.45 | 269.36 | 295.78 | -0.19% | — | passed |
| wevu:vue-page-template:repeat:edit | 20 | 321.54 | 320.59 | 327.95 | 327.34 | -0.29% | — | passed |
| wevu:vue-page-template:repeat:restore | 20 | 189.68 | 187.81 | 296.94 | 208.12 | -0.98% | — | passed |

## 组件注册构建

| 场景 | 对数 | 基线 P50 | 候选 P50 | 基线 P95 | 候选 P95 | 变化 | 复核变化 | 判定 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1:automatic:first | 7 | 860.18 | 879.53 | 878.38 | 936.14 | +2.25% | — | passed |
| 1:automatic:repeat | 7 | 846.64 | 860.83 | 865.69 | 945.08 | +1.68% | — | passed |
| 1:manual:first | 7 | 1068.47 | 1051.81 | 1214.39 | 1106.38 | -1.56% | — | passed |
| 1:manual:repeat | 7 | 839.01 | 840.05 | 876.29 | 851.06 | +0.12% | — | passed |
| 20:automatic:first | 7 | 873.90 | 868.04 | 944.81 | 887.04 | -0.67% | — | passed |
| 20:automatic:repeat | 7 | 847.63 | 853.59 | 882.84 | 927.44 | +0.70% | — | passed |
| 20:manual:first | 7 | 856.38 | 853.37 | 876.80 | 885.46 | -0.35% | — | passed |
| 20:manual:repeat | 7 | 842.19 | 840.22 | 850.78 | 867.07 | -0.23% | — | passed |
| 50:automatic:first | 7 | 874.79 | 873.63 | 903.52 | 916.67 | -0.13% | — | passed |
| 50:automatic:repeat | 7 | 867.69 | 866.48 | 875.45 | 944.91 | -0.14% | — | passed |
| 50:manual:first | 7 | 848.74 | 859.29 | 866.77 | 938.53 | +1.24% | — | passed |
| 50:manual:repeat | 7 | 854.45 | 851.03 | 879.85 | 861.13 | -0.40% | — | passed |
| 69:automatic:first | 7 | 874.72 | 874.57 | 888.46 | 926.21 | -0.02% | — | passed |
| 69:automatic:repeat | 7 | 856.61 | 860.34 | 953.24 | 886.48 | +0.44% | — | passed |
| 69:manual:first | 7 | 860.74 | 870.79 | 899.99 | 878.92 | +1.17% | — | passed |
| 69:manual:repeat | 7 | 849.52 | 860.64 | 871.42 | 958.29 | +1.31% | — | passed |

## 组件注册热更新

| 场景 | 对数 | 基线 P50 | 候选 P50 | 基线 P95 | 候选 P95 | 变化 | 复核变化 | 判定 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1:automatic:first:edit | 20 | 405.23 | 406.96 | 438.18 | 425.30 | +0.43% | — | passed |
| 1:automatic:first:restore | 20 | 255.44 | 176.64 | 289.41 | 286.16 | -30.85% | — | passed |
| 1:automatic:repeat:edit | 20 | 155.93 | 221.59 | 265.27 | 266.46 | +42.11% | -0.74% | unstable |
| 1:automatic:repeat:restore | 20 | 260.18 | 201.08 | 273.35 | 264.92 | -22.72% | — | passed |
| 1:manual:first:edit | 20 | 372.88 | 396.55 | 392.14 | 431.44 | +6.35% | +12.60% | regression |
| 1:manual:first:restore | 20 | 201.85 | 201.79 | 224.25 | 212.22 | -0.03% | — | passed |
| 1:manual:repeat:edit | 20 | 259.11 | 251.47 | 265.74 | 275.98 | -2.95% | — | passed |
| 1:manual:repeat:restore | 20 | 250.92 | 204.69 | 279.04 | 269.95 | -18.42% | — | passed |
| 20:automatic:first:edit | 20 | 399.69 | 403.56 | 498.48 | 490.06 | +0.97% | — | passed |
| 20:automatic:first:restore | 20 | 235.79 | 235.88 | 248.49 | 251.67 | +0.04% | — | passed |
| 20:automatic:repeat:edit | 20 | 260.75 | 255.22 | 265.35 | 273.47 | -2.12% | — | passed |
| 20:automatic:repeat:restore | 20 | 260.16 | 256.66 | 264.23 | 272.45 | -1.34% | — | passed |
| 20:manual:first:edit | 20 | 434.52 | 427.59 | 446.58 | 442.09 | -1.59% | — | passed |
| 20:manual:first:restore | 20 | 214.17 | 215.09 | 260.74 | 227.21 | +0.43% | — | passed |
| 20:manual:repeat:edit | 20 | 266.84 | 227.72 | 275.44 | 272.92 | -14.66% | — | passed |
| 20:manual:repeat:restore | 20 | 225.18 | 151.33 | 274.61 | 260.64 | -32.79% | — | passed |
| 50:automatic:first:edit | 20 | 504.85 | 508.44 | 540.89 | 534.82 | +0.71% | — | passed |
| 50:automatic:first:restore | 20 | 217.30 | 220.07 | 227.42 | 237.40 | +1.27% | — | passed |
| 50:automatic:repeat:edit | 20 | 170.46 | 226.14 | 266.16 | 266.68 | +32.67% | +13.79% | regression |
| 50:automatic:repeat:restore | 20 | 257.12 | 154.53 | 273.22 | 271.82 | -39.90% | — | passed |
| 50:manual:first:edit | 20 | 411.34 | 456.54 | 504.24 | 500.32 | +10.99% | +1.62% | unstable |
| 50:manual:first:restore | 20 | 192.59 | 188.76 | 296.82 | 308.18 | -1.99% | — | passed |
| 50:manual:repeat:edit | 20 | 209.91 | 222.55 | 233.10 | 237.22 | +6.02% | -1.84% | unstable |
| 50:manual:repeat:restore | 20 | 209.20 | 245.07 | 292.31 | 312.12 | +17.15% | +2.13% | unstable |
| 69:automatic:first:edit | 20 | 545.50 | 559.12 | 575.33 | 579.66 | +2.50% | — | passed |
| 69:automatic:first:restore | 20 | 221.65 | 221.28 | 237.48 | 235.35 | -0.16% | — | passed |
| 69:automatic:repeat:edit | 20 | 226.35 | 228.60 | 260.00 | 242.71 | +0.99% | — | passed |
| 69:automatic:repeat:restore | 20 | 242.55 | 265.87 | 282.69 | 281.14 | +9.61% | +3.13% | unstable |
| 69:manual:first:edit | 20 | 475.13 | 496.28 | 516.09 | 517.05 | +4.45% | — | passed |
| 69:manual:first:restore | 20 | 283.10 | 282.63 | 311.12 | 296.11 | -0.17% | — | passed |
| 69:manual:repeat:edit | 20 | 224.14 | 222.76 | 236.82 | 233.56 | -0.62% | — | passed |
| 69:manual:repeat:restore | 20 | 226.47 | 232.42 | 317.28 | 310.48 | +2.63% | — | passed |
