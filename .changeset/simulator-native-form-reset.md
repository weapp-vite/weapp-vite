---
"@mpcore/simulator": patch
---

fix(simulator): 点击原生表单中的 `form-type="reset"` 按钮时触发所属表单的 `reset` 事件，使页面可以在 `bind:reset` 中恢复受控字段。禁用或不属于表单的按钮不会触发重置。
