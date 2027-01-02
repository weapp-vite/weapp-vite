use super::*;
use crate::SCRIPT_PARSE_COUNT;

fn input(code: &str, filename: &str) -> NativeCompilerScriptInput {
    NativeCompilerScriptInput {
        code: code.to_string().into(),
        filename: Some(filename.to_string()),
        page_feature_modules: None,
        page_feature_hook_to_feature_json: None,
        collect_on_page_scroll_diagnostics: None,
    }
}

fn page_feature_input(code: &str) -> NativeCompilerScriptInput {
    NativeCompilerScriptInput {
        code: code.to_string().into(),
        filename: Some("page.ts".to_string()),
        page_feature_modules: Some(vec![
            "wevu".to_string(),
            "wevu/router".to_string(),
            "wevu/dev/router".to_string(),
        ]),
        page_feature_hook_to_feature_json: Some(
            r#"{"onPageScroll":"enableOnPageScroll","usePageScrollRestoration":"enableOnPageScroll","onPullDownRefresh":"enableOnPullDownRefresh","onReachBottom":"enableOnReachBottom","onRouteDone":"enableOnRouteDone","onTabItemTap":"enableOnTabItemTap","onResize":"enableOnResize","onShareAppMessage":"enableOnShareAppMessage","onShareTimeline":"enableOnShareTimeline","onAddToFavorites":"enableOnAddToFavorites","onSaveExitState":"enableOnSaveExitState"}"#.to_string(),
        ),
        collect_on_page_scroll_diagnostics: None,
    }
}

#[test]
fn compiler_registered_components_accepts_only_proven_static_objects() {
    let results = analyze_compiler_scripts_native(vec![input(
        "export default { name: 'Page', components: { Card, Local: Other, 'custom-card': Card } }",
        "page.ts",
    )]);
    let components = results[0]
        .as_ref()
        .unwrap()
        .registered_components
        .as_ref()
        .unwrap();
    let registrations: Vec<_> = components
        .iter()
        .map(|component| (component.name.as_str(), component.local.as_str()))
        .collect();
    assert_eq!(
        registrations,
        [
            ("Card", "Card"),
            ("Local", "Other"),
            ("custom-card", "Card")
        ]
    );

    for code in [
        "const a = 1",
        "export default { name: 'Page' }",
        "export default { components: {} }",
    ] {
        let results = analyze_compiler_scripts_native(vec![input(code, "page.ts")]);
        assert!(
            results[0]
                .as_ref()
                .unwrap()
                .registered_components
                .as_ref()
                .unwrap()
                .is_empty()
        );
    }
    for code in [
        "export default defineComponent({ components: { Card } })",
        "const page = { components: { Card } }; export default page",
        "export default Object.assign({}, { components: { Card } })",
        "export default { ...rest, components: { Card } }",
        "export default { ['components']: { Card } }",
        "export default { get components() { return { Card } } }",
        "export default { components: {}, components: { Card } }",
        "export default { components: { ...rest, Card } }",
        "export default { components: { Card, Card: Other } }",
        "export default { components: { [name]: Card } }",
        "export default { components: { Card() {} } }",
        "export default { components: { Card: () => Other } }",
        "export default { components: { Card: (Other as object) } }",
        "export default { components: table }",
        "export default ({ components: { Card } } as object)",
    ] {
        let results = analyze_compiler_scripts_native(vec![input(code, "page.ts")]);
        assert!(
            results[0].as_ref().unwrap().registered_components.is_none(),
            "{code}"
        );
    }
}

#[test]
fn compiler_batch_rejects_ambient_modules_without_losing_neighbors() {
    for code in [
        "import Card from 'native/card'; export default { components: { Card } }; declare module 'virtual:card' { const Ambient: any; export default Ambient; }",
        "import Card from 'native/card'; export default { components: { Card } }; declare module 'virtual:card' { import Card from 'native/ambient'; }",
        "declare module 'virtual:card' { const Ambient: any; export default Ambient; } import Card from 'native/card'; export default { components: { Card } };",
        "export default {}; namespace Ambient { export namespace Nested { export const marker = 'ambient'; } }",
        "export default {}; declare global { interface Ambient { title: string } }",
    ] {
        SCRIPT_PARSE_COUNT.set(0);
        let results = analyze_compiler_scripts_native(vec![
            input("export default {}", "page.ts"),
            input(code, "page.ts"),
            input("const title = 'ambient'", "page.ts"),
            input(code, "page.ts"),
        ]);
        assert_eq!(SCRIPT_PARSE_COUNT.get(), 3);
        assert!(results[0].is_some());
        assert!(results[1].is_none(), "{code}");
        assert!(results[2].is_some());
        assert!(results[3].is_none(), "{code}");
    }
}

#[test]
fn compiler_batch_preserves_valid_results_and_caches_failed_parses() {
    SCRIPT_PARSE_COUNT.set(0);
    let results = analyze_compiler_scripts_native(vec![
        input("export default {}", "page.ts"),
        input("const =", "page.ts"),
        input("const element = <view />", "page.tsx"),
        input("const element = <view />", "page.ts"),
        input("const =", "page.ts"),
        input("export default {}", "page.ts"),
    ]);

    assert_eq!(SCRIPT_PARSE_COUNT.get(), 4);
    assert_eq!(results.len(), 6);
    assert!(results[0].is_some());
    assert!(results[1].is_none());
    assert!(results[2].is_some());
    assert!(results[3].is_none());
    assert!(results[4].is_none());
    assert!(results[5].is_some());
}

#[test]
fn compiler_batch_rejects_lone_surrogate_without_parsing_or_losing_valid_items() {
    SCRIPT_PARSE_COUNT.set(0);
    let mut invalid = input("", "page.ts");
    invalid.code = Utf16String::from(vec![0xD800]);
    let results =
        analyze_compiler_scripts_native(vec![invalid, input("export default {}", "page.ts")]);
    assert_eq!(SCRIPT_PARSE_COUNT.get(), 1);
    assert!(results[0].is_none());
    assert!(results[1].is_some());
}

#[test]
fn compiler_batch_rejects_escaped_surrogates_in_decoded_summary_values() {
    for code in [
        r#"import Card from './\uD800.vue'"#,
        r#"import { '\uDC00' as Card } from './card'"#,
        r#"export { Card as '\uD800' } from './card'"#,
        r#"export default { components: { '\uD800': Card } }"#,
        r#"defineOptions({ name: '\uDC00' })"#,
        r#"defineOptions({ '\uD800': 'value' })"#,
    ] {
        SCRIPT_PARSE_COUNT.set(0);
        let results = analyze_compiler_scripts_native(vec![
            input(code, "page.ts"),
            input(
                r#"import Card from './中文-\uD83D\uDE00.vue'; defineOptions({ name: '😀' })"#,
                "page.ts",
            ),
            input(code, "page.ts"),
        ]);
        assert_eq!(SCRIPT_PARSE_COUNT.get(), 2);
        assert!(results[0].is_none(), "{code}");
        assert!(results[2].is_none(), "{code}");
        let valid = results[1].as_ref().unwrap();
        assert_eq!(valid.imports[0].source, "./中文-😀.vue");
        assert_eq!(valid.define_options_statements.len(), 1);
    }
}

#[test]
fn compiler_macro_spans_preserve_statements_and_utf16_boundaries() {
    let statements = [
        "(defineOptions({ name: '😀' }));",
        "defineOptions({ name: '后续' })",
    ];
    let code = format!(
        "// 中文 😀\r\nconst emoji = '🌞';\r\n{}\r\n{}\nfunction nested() {{ defineOptions({{ name: 'nested' }}) }}\ndefineOptions?.({{}});\nwrapper(defineOptions({{}}));\n(defineOptions({{}}) as object);\nvoid defineOptions({{}});\n",
        statements[0], statements[1],
    );
    let results = analyze_compiler_scripts_native(vec![input(&code, "page.ts")]);
    let spans = &results[0].as_ref().unwrap().define_options_statements;
    assert_eq!(spans.len(), 2);
    let utf16: Vec<u16> = code.encode_utf16().collect();
    for (span, statement) in spans.iter().zip(statements) {
        assert_eq!(
            String::from_utf16(&utf16[span.start as usize..span.end as usize]).unwrap(),
            statement
        );
    }
}

#[test]
fn compiler_parse_counts_are_isolated_between_simultaneous_threads() {
    let barrier = std::sync::Barrier::new(2);
    std::thread::scope(|scope| {
        for count in [1, 2] {
            let barrier = &barrier;
            scope.spawn(move || {
                SCRIPT_PARSE_COUNT.set(0);
                for _ in 0..count {
                    analyze_compiler_scripts_native(vec![input("export default {}", "page.ts")]);
                }
                barrier.wait();
                assert_eq!(SCRIPT_PARSE_COUNT.get(), count);
            });
        }
    });
}

#[test]
fn compiler_batch_reuses_identical_summary_and_returns_owned_values() {
    SCRIPT_PARSE_COUNT.set(0);
    let code = "import Card from './card.vue'; defineOptions({ name: 'Page' }); export default { components: { Card } }";
    let mut results =
        analyze_compiler_scripts_native(vec![input(code, "page.ts"), input(code, "page.ts")]);

    assert_eq!(SCRIPT_PARSE_COUNT.get(), 1);
    let first = results[0].as_ref().expect("first item should parse");
    let second = results[1].as_ref().expect("second item should parse");
    assert_eq!(first.imports, second.imports);
    assert_eq!(first.define_options_statements.len(), 1);
    assert_eq!(
        second.define_options_statements[0].start,
        first.define_options_statements[0].start
    );
    assert_eq!(
        second.define_options_statements[0].end,
        first.define_options_statements[0].end
    );
    assert_eq!(
        first.registered_components.as_ref().unwrap()[0].name,
        "Card"
    );
    assert_eq!(
        second.registered_components.as_ref().unwrap()[0].local,
        "Card"
    );

    let first = results[0].as_mut().unwrap();
    first.imports[0].source.clear();
    first.define_options_statements.clear();
    first.registered_components.as_mut().unwrap()[0]
        .name
        .clear();
    let second = results[1].as_ref().unwrap();
    assert_eq!(second.imports[0].source, "./card.vue");
    assert_eq!(second.define_options_statements.len(), 1);
    assert_eq!(
        second.registered_components.as_ref().unwrap()[0].name,
        "Card"
    );
}

#[test]
fn compiler_batch_collects_page_feature_flags_in_call_order_from_the_same_walk() {
    let code = r#"
import { onResize as resize, onPageScroll } from 'wevu/router';
import * as router from 'wevu/dev/router';
import { onPullDownRefresh as refresh } from 'other-router';
resize(() => {});
router.onShareTimeline?.(() => {});
onPageScroll(() => {});
refresh(() => {});
"#;
    let result = analyze_compiler_scripts_native(vec![page_feature_input(code)]);
    assert_eq!(
        result[0]
            .as_ref()
            .unwrap()
            .page_feature_flags
            .as_ref()
            .unwrap(),
        &[
            "enableOnResize".to_string(),
            "enableOnShareTimeline".to_string(),
            "enableOnPageScroll".to_string(),
        ]
    );

    let mut input = page_feature_input(code);
    input.page_feature_modules = None;
    input.page_feature_hook_to_feature_json = None;
    let without_page_features = analyze_compiler_scripts_native(vec![input]);
    assert!(
        without_page_features[0]
            .as_ref()
            .unwrap()
            .page_feature_flags
            .is_none()
    );
}

#[test]
fn compiler_batch_skips_page_call_collection_when_not_requested() {
    let code = "function setup() { onResize(() => {}); router.onReachBottom(() => {}) }";
    let allocator = oxc_allocator::Allocator::default();
    let program = crate::parse_program(&allocator, code, Some("page.ts".to_string()), true)
        .expect("script should parse");
    let mut visitor = CompilerDiagnosticVisitor::default();

    visitor.visit_program(&program);

    assert!(visitor.page_feature_calls.is_empty());
}

#[test]
fn compiler_batch_collects_scroll_diagnostics_with_page_features_in_one_parse() {
    let code = "import { onPageScroll } from 'wevu'\nonPageScroll(() => {\n  this.setData({ top: 1 })\n  wx.getStorageSync('key')\n})";
    let mut input = page_feature_input(code);
    input.collect_on_page_scroll_diagnostics = Some(true);
    SCRIPT_PARSE_COUNT.set(0);

    let results = analyze_compiler_scripts_native(vec![input]);

    assert_eq!(SCRIPT_PARSE_COUNT.get(), 1);
    let analysis = results[0].as_ref().unwrap();
    assert_eq!(
        analysis.page_feature_flags.as_ref().unwrap(),
        &["enableOnPageScroll".to_string()]
    );
    assert_eq!(
        analysis.on_page_scroll_diagnostics.as_ref().unwrap(),
        &[
            NativeOnPageScrollDiagnostic {
                kind: "setData".to_string(),
                line: 2,
                column: 14,
                source_label: "onPageScroll(...)".to_string(),
                sync_api: None,
            },
            NativeOnPageScrollDiagnostic {
                kind: "syncApi".to_string(),
                line: 2,
                column: 14,
                source_label: "onPageScroll(...)".to_string(),
                sync_api: Some("wx.getStorageSync".to_string()),
            },
        ]
    );
}

#[test]
fn compiler_reserved_props_diagnostics_share_parse_and_return_owned_offsets() {
    SCRIPT_PARSE_COUNT.set(0);
    let code = "const emoji = '😀'; defineOptions({ name: 'Page' }); defineProps(['slot'])";
    let offset = code[..code.find("defineProps").unwrap()]
        .encode_utf16()
        .count() as u32;
    let mut results = analyze_compiler_scripts_native(vec![
        input(code, "page.ts"),
        input(code, "page.ts"),
        input("defineProps<{ id: string }>()", "page.ts"),
        input("defineProps({ title: String })", "page.ts"),
    ]);

    assert_eq!(SCRIPT_PARSE_COUNT.get(), 3);
    let first = results[0].as_ref().unwrap();
    assert_eq!(first.define_options_statements.len(), 1);
    assert_eq!(
        first.reserved_props_diagnostic,
        Some(NativeReservedPropsDiagnostic {
            warning_offset: Some(offset),
        })
    );
    results[0]
        .as_mut()
        .unwrap()
        .reserved_props_diagnostic
        .as_mut()
        .unwrap()
        .warning_offset = None;
    assert_eq!(
        results[1].as_ref().unwrap().reserved_props_diagnostic,
        Some(NativeReservedPropsDiagnostic {
            warning_offset: Some(offset),
        })
    );
    assert!(
        results[2]
            .as_ref()
            .unwrap()
            .reserved_props_diagnostic
            .is_none()
    );
    assert_eq!(
        results[3].as_ref().unwrap().reserved_props_diagnostic,
        Some(NativeReservedPropsDiagnostic {
            warning_offset: None,
        })
    );
}

#[test]
fn compiler_reserved_props_rejects_recovered_parse_without_losing_valid_items() {
    let code = "const value; defineProps({ id: String })";
    let results = analyze_compiler_scripts_native(vec![
        input(code, "page.ts"),
        input("defineProps(['id'])", "page.ts"),
        input(code, "page.ts"),
    ]);

    assert!(results[0].is_none());
    assert!(results[2].is_none());
    assert_eq!(
        results[1].as_ref().unwrap().reserved_props_diagnostic,
        Some(NativeReservedPropsDiagnostic {
            warning_offset: Some(0),
        })
    );
}

#[test]
fn shared_program_retains_independent_requests_and_order() {
    SCRIPT_PARSE_COUNT.set(0);
    let mut first = page_feature_input(
        "import { onResize } from 'wevu'; onResize(() => {}); export default {}",
    );
    first.filename = Some("same.ts".to_string());
    let source = String::from_utf16(&first.code).unwrap();
    let mut scroll = input(&source, "same.ts");
    scroll.collect_on_page_scroll_diagnostics = Some(true);
    let results = analyze_compiler_scripts_native(vec![
        first,
        input("const =", "same.ts"),
        scroll,
        input(&source, "same.ts"),
        input(&source, "same.ts"),
    ]);
    assert_eq!(SCRIPT_PARSE_COUNT.get(), 2);
    let features = results[0].as_ref().unwrap();
    assert_eq!(
        features.page_feature_flags.as_deref().unwrap(),
        ["enableOnResize"]
    );
    assert!(features.on_page_scroll_diagnostics.is_none());
    assert!(results[1].is_none());
    let scroll_result = results[2].as_ref().unwrap();
    assert!(scroll_result.on_page_scroll_diagnostics.is_some());
    assert!(scroll_result.page_feature_flags.is_none());
    for item in &results[3..] {
        let facts = item.as_ref().unwrap();
        assert!(facts.has_default_export);
        assert!(facts.page_feature_flags.is_none());
        assert!(facts.on_page_scroll_diagnostics.is_none());
    }
}
