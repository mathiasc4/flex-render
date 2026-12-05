/**
 * Modular shader layer demo.
 *
 * Every registered graph config template (ShaderNodeGraphConfigTemplateRegistry) is a preset,
 * shown in two viewers side by side: the original ShaderLayer it was translated from, and a
 * `modular` shader layer running the node graph. Picking a preset rebuilds both viewers with
 * that preset's data and loads the graph into the node graph editor. Editor changes reach the
 * modular viewer only through "Apply to modular viewer", and never change the template.
 * Both viewers pan and zoom together.
 *
 * Page structure, data sources and viewer setup follow the shader gallery
 * (shader-gallery.js); all data comes from ./synthetic-pathology-sources.js.
 */

/*
 * Shader parameter names (use_channel0, ...) and node control names (fg_color, ...) are
 * public config keys, so they are snake_case by definition.
 */
/* eslint-disable camelcase */
(function($) {

    /**
     * Three overlapping class memberships, each heatmap → pattern with its own pattern, spacing and
     * phase, stacked with over nodes (core on top). The node-graph counterpart of the shader gallery's
     * "Three classes, stacked patterns": a group of three patternmap layers blended source-over.
     * Source slots 0, 1 and 2 are the stroma, invasive-margin and core class fields.
     */
    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("patternmap-stack", {
        nodes: {
            stroma_src: {  // eslint-disable-line camelcase
                type: "sample",
                params: { sourceIndex: 0, channelIndexes: [0] },
            },
            stroma: {
                type: "heatmap",
                inputs: { value: "stroma_src.value" },
                controls: { color: "#2e7d32", threshold: 30 },
            },
            stroma_pattern: {  // eslint-disable-line camelcase
                type: "pattern",
                inputs: { value: "stroma.color" },
                controls: { pattern_type: 1, spacing: 18, line_width: 1.5, rotation: 0 },  // eslint-disable-line camelcase
            },

            invasive_src: {  // eslint-disable-line camelcase
                type: "sample",
                params: { sourceIndex: 1, channelIndexes: [0] },
            },
            invasive: {
                type: "heatmap",
                inputs: { value: "invasive_src.value" },
                controls: { color: "#ef6c00", threshold: 28 },
            },
            invasive_pattern: {  // eslint-disable-line camelcase
                type: "pattern",
                inputs: { value: "invasive.color" },
                controls: { pattern_type: 2, spacing: 22, line_width: 2, offset_x: 7 },  // eslint-disable-line camelcase
            },

            core_src: {  // eslint-disable-line camelcase
                type: "sample",
                params: { sourceIndex: 2, channelIndexes: [0] },
            },
            core: {
                type: "heatmap",
                inputs: { value: "core_src.value" },
                controls: { color: "#ad1457", threshold: 26 },
            },
            core_pattern: {  // eslint-disable-line camelcase
                type: "pattern",
                inputs: { value: "core.color" },
                controls: { pattern_type: 3, spacing: 14, line_width: 2.5 },  // eslint-disable-line camelcase
            },

            // The gallery group's order: stroma at the bottom, then invasive margin, core on top.
            invasive_over_stroma: {  // eslint-disable-line camelcase
                type: "blend",
                params: { mode: "source-over" },
                inputs: { top: "invasive_pattern.color", bottom: "stroma_pattern.color" },
            },
            core_over_rest: {  // eslint-disable-line camelcase
                type: "blend",
                params: { mode: "source-over" },
                inputs: { top: "core_pattern.color", bottom: "invasive_over_stroma.color" },
            },
        },
        output: "core_over_rest.color",
    });

    const SP = $.SyntheticPathology;
    const GRAPH_TEMPLATES = $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry;
    const NODE_CLASSES = $.FlexRenderer.ShaderNodeClassRegistry;

    const LAYER_ID = "modular";
    const ORIGINAL_LAYER_ID = "original";
    const DEFAULT_PRESET_ID = "identity";
    const SHARED_CONTEXT_KEY = "modular-demo";
    const EDITOR_HEIGHT = 640;

    // ------------------------------------------------------------ source helpers

    const SLIDE = "slide";   // placeholder replaced by the resolved slide source

    function he(extra) {
        return $.extend({ type: "synthetic-he" }, extra || {});
    }

    function scalar(field) {
        return { type: "synthetic-scalar", field: field };
    }

    const IF_SOURCE = { type: "synthetic-if" };

    // Marks a source that should be sampled nearest-neighbour: class/label maps
    // must not be interpolated into values that belong to no class.
    function crisp(source) {
        return { tileSource: source, crisp: true };
    }

    /**
     * A small procedurally drawn annotation stamp for the `texture` preset.
     *
     * Opaque white background on purpose: the texture node blends with
     * min(slide.rgb, texture.rgb), and white is the identity for min(), so the stamp
     * reads as a watermark instead of blanking the slide.
     */
    function makeAnnotationTexture() {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, size, size);

        ctx.strokeStyle = "#1d6f8c";
        ctx.lineWidth = 6;
        ctx.strokeRect(14, 14, size - 28, size - 28);

        ctx.strokeStyle = "rgba(29, 111, 140, 0.35)";
        ctx.lineWidth = 3;
        for (let i = -size; i < size * 2; i += 26) {
            ctx.beginPath();
            ctx.moveTo(i, 0);
            ctx.lineTo(i - size, size);
            ctx.stroke();
        }

        ctx.fillStyle = "#0f4d63";
        ctx.font = "bold 46px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("ROI", size / 2, size / 2);

        return canvas.toDataURL("image/png");
    }

    // Opening framings, in OpenSeadragon viewport coordinates (the slide is the unit square).
    const VIEW_NUCLEAR = { x: 0.325, y: 0.385, size: 0.035 };
    const VIEW_TISSUE = { x: 0.26, y: 0.32, size: 0.16 };
    const VIEW_CELLULAR = { x: 0.28, y: 0.34, size: 0.2 };

    // ------------------------------------------------------------ preset metadata

    /**
     * Gallery-style presentation and data for each graph config template, keyed by template key.
     *
     * `sources` are the tiled images opened in the viewer; `tiledImages` are the indexes the
     * modular layer binds (its source slot 0 is the first of them). Templates without an entry
     * here still appear as presets, on the slide.
     */
    const PRESET_META = {
        "identity": {
            title: "H&E baseline",
            blurb: "The unmodified slide through a single sample node. Everything else is measured against this.",
            sources: [SLIDE],
            tiledImages: [0]
        },
        "negative": {
            title: "Negative",
            view: VIEW_NUCLEAR,
            blurb: "sample → invert on the RGB channels: the node-graph counterpart of the gallery's demo-registered negative layer.",
            sources: [SLIDE],
            tiledImages: [0]
        },
        "gamma": {
            title: "Gamma",
            view: VIEW_NUCLEAR,
            blurb: "sample → gamma on the RGB channels. Gamma is a node control: change its default in the editor's inspector.",
            sources: [SLIDE],
            tiledImages: [0]
        },
        "sobel": {
            title: "Sobel edges on the slide",
            view: VIEW_NUCLEAR,
            blurb: "A 3×3 RGB neighbourhood sample feeds sobel-gradient → gradient-magnitude → colorize, with the slide's " +
                "alpha from a second sample. Nuclear membranes and the tissue border light up.",
            sources: [SLIDE],
            tiledImages: [0]
        },
        "stain-separation": {
            title: "Hematoxylin, reconstructed",
            view: VIEW_NUCLEAR,
            blurb: "Ruifrok–Johnston deconvolution keeping the hematoxylin channel, re-rendered as the slide would look " +
                "stained with hematoxylin alone. The node also outputs the raw concentration for further nodes.",
            sources: [SLIDE],
            tiledImages: [0],
            note: "Intensity is a display gain and single-stain concentrations are small: raise its default in the inspector if the stain looks faint."
        },
        "threshold": {
            title: "Global threshold",
            view: VIEW_CELLULAR,
            blurb: "One cut-off for the whole slide, on the red channel the template samples. " +
                "Switch the sample node's channelIndexes to [1] in the editor to threshold the more hematoxylin-sensitive green.",
            sources: [SLIDE],
            tiledImages: [0]
        },
        "adaptive_threshold": {
            title: "Adaptive threshold",
            view: VIEW_CELLULAR,
            blurb: "A local mean instead of a global cut-off. The node samples its own neighbourhood, measured in " +
                "source-image pixels, so the decision boundary stays meaningful across zoom.",
            sources: [SLIDE],
            tiledImages: [0]
        },
        "heatmap": {
            title: "Tumour probability heatmap",
            blurb: "A continuous probability map through the heatmap node: thresholded colour with the value as opacity. " +
                "Drag the threshold to sweep the boundary.",
            sources: [SLIDE, scalar("tumour-prob")],
            tiledImages: [1]
        },
        "colormap": {
            title: "Four-class grade map",
            blurb: "A discrete class map through the colormap node: a 4-step palette and an advanced slider with " +
                "three breaks, since color.steps must equal threshold.breaks.length + 1. Click a slider interval " +
                "to hide that class. Connect breaks makes the colour boundaries follow the breaks; while the breaks " +
                "sit on the even quarters both settings give the same steps, so drag a break first. Each grade is " +
                "a single value at the middle of its band, so the image only changes once a break crosses one.",
            sources: [SLIDE, scalar("grade-classes")],
            tiledImages: [1],
            note: "Keeping colour steps equal to breaks + 1 relies on the node init hook (ShaderNodeGraph#init) being called by the modular layer."
        },
        "gridheatmap": {
            title: "Nuclear density, grid cells",
            blurb: "sample → colormap → grid-fade: the colormap drawn as cells whose interiors fade as you zoom in.",
            sources: [SLIDE, scalar("nuclei-density")],
            tiledImages: [1],
            note: "Keeping colour steps equal to breaks + 1 relies on the node init hook (ShaderNodeGraph#init) being called by the modular layer."
        },
        "patternmap": {
            title: "Invasive margin, patterned",
            blurb: "sample → heatmap → pattern: a class membership shown through a sparse, zoom-stable pattern so the " +
                "underlying data stays readable.",
            sources: [SLIDE, scalar("class-invasive")],
            tiledImages: [1]
        },
        "patternmap-stack": {
            title: "Three classes, stacked patterns",
            blurb: "Three overlapping class memberships at once. Solid fills would hide each other, so each class " +
                "gets a different pattern, spacing and phase — all in screen pixels, so density is zoom-stable. " +
                "The original stacks three patternmap layers in a group; the graph stacks three heatmap → pattern " +
                "chains with over nodes.",
            sources: [SLIDE, scalar("class-stroma"), scalar("class-invasive"), scalar("class-core")],
            tiledImages: [1, 2, 3]
        },
        "iconmap": {
            title: "Class icons",
            blurb: "The class map rendered as one repeated glyph per class. The node samples each marker cell at its centre.",
            sources: [SLIDE, crisp(scalar("grade-classes"))],
            tiledImages: [1],
            note: "Up to 8 classes. Changing the number of breaks rebuilds the shader through the node init hook."
        },
        "bipolar-heatmap": {
            title: "Expression, up and down",
            blurb: "A diverging field centred on 0.5: up-regulated in the lesion, down-regulated in the reactive rim, " +
                "transparent where there is no change.",
            sources: [SLIDE, scalar("expression-delta")],
            tiledImages: [1]
        },
        "edge": {
            title: "Lesion contour",
            blurb: "Only the iso-contour of a region mask, with separate colours for the inside and outside of the boundary.",
            sources: [SLIDE, scalar("mask")],
            tiledImages: [1]
        },
        "single_channel": {
            title: "Multiplex IF, one marker",
            view: VIEW_NUCLEAR,
            blurb: "Channel 0 of the eight-marker IF stack through the input window and tint. Change the sample node's " +
                "channelIndexes to pick another marker. Channel order: " + (SP && SP.markers ? SP.markers.join(", ") : "—") + ".",
            sources: [IF_SOURCE],
            tiledImages: [0]
        },
        "grid": {
            title: "Image-anchored measurement grid",
            blurb: "A grid in image pixels, not screen pixels: it pans and zooms with the slide, and adaptive_lod snaps " +
                "the cell size so the on-screen spacing stays sane at every level.",
            sources: [SLIDE],
            tiledImages: [0]
        },
        "texture": {
            title: "Atlas texture overlay",
            view: VIEW_TISSUE,
            blurb: "Blends an atlas-backed image over the slide with a min() mask, so a stamp drawn on white reads as a " +
                "watermark. The demo seeds the atlas with a procedurally drawn stamp; the control still accepts uploads.",
            sources: [SLIDE],
            tiledImages: [0],
            // Node controls live on the layer under their flattened name: m_<nodeId>_<control>.
            seedTexture: { layerId: LAYER_ID, controlName: "m_texture_texture" }
        },
        "fisheye-lens": {
            title: "Fisheye magnifier",
            view: VIEW_TISSUE,
            blurb: "Move the pointer over the viewer: the screen-space lens follows it. The lens button defaults to " +
                "hover; set it to Primary in the controls to require a held mouse button.",
            sources: [SLIDE],
            tiledImages: [0],
            note: "Pointer state is forwarded to the shader while normal viewer pan and zoom remain available."
        }
    };

    /**
     * The original ShaderLayer each template was translated from, with the channel selection the
     * template's sample nodes use and otherwise default params, so both viewers start equivalent.
     * `null` (or a template missing here) means there is no single original layer to compare with.
     */
    const ORIGINAL_LAYERS = {
        "identity": { type: "identity", params: { use_channel0: "rgba" } },
        "negative": null,   // the registry ships no invert/negative ShaderLayer
        "gamma": { type: "identity", params: { use_channel0: "rgb", use_gamma: 1 } },
        "sobel": { type: "sobel", params: { use_channel0: "rgb" } },
        "stain-separation": { type: "stain-separation", params: { use_channel0: "rgb" } },
        "threshold": { type: "threshold", params: { use_channel0: "r" } },
        "adaptive_threshold": { type: "adaptive_threshold", params: { use_channel0: "r" } },
        "heatmap": { type: "heatmap", params: { use_channel0: "r" } },
        "colormap": {
            type: "colormap",
            params: {
                color: { type: "colormap", default: "Spectral", steps: 4, mode: "diverging", continuous: false },
                threshold: { type: "advanced_slider", breaks: [0.25, 0.5, 0.75], mask: [1, 1, 1, 1] },
                connect: true
            }
        },
        "gridheatmap": { type: "gridheatmap", params: {} },
        "patternmap": { type: "patternmap", params: { use_channel0: "r" } },
        // A whole layer config rather than one layer's params: the gallery's group of three
        // patternmap layers, each bound to its own class field.
        "patternmap-stack": {
            type: "group",
            config: {
                type: "group",
                order: ["stroma", "invasive", "core"],
                shaders: {
                    stroma: {
                        name: "Stroma", type: "patternmap", tiledImages: [1],
                        params: {
                            use_channel0: "r", color: "#2e7d32", threshold: 30,
                            pattern_type: 1, spacing: 18, line_width: 1.5, rotation: 0,
                            use_mode: "blend", use_blend: "source-over"
                        }
                    },
                    invasive: {
                        name: "Invasive margin", type: "patternmap", tiledImages: [2],
                        params: {
                            use_channel0: "r", color: "#ef6c00", threshold: 28,
                            pattern_type: 2, spacing: 22, line_width: 2, offset_x: 7,
                            use_mode: "blend", use_blend: "source-over"
                        }
                    },
                    core: {
                        name: "Core", type: "patternmap", tiledImages: [3],
                        params: {
                            use_channel0: "r", color: "#ad1457", threshold: 26,
                            pattern_type: 3, spacing: 14, line_width: 2.5,
                            use_mode: "blend", use_blend: "source-over"
                        }
                    }
                }
            }
        },
        "iconmap": { type: "iconmap", params: { use_channel0: "r" } },
        "bipolar-heatmap": { type: "bipolar-heatmap", params: {} },
        "edge": { type: "edge", params: { use_channel0: "r" } },
        "single_channel": { type: "single_channel", params: { use_channel0: "r", use_channel_base0: 0 } },
        "grid": { type: "grid", params: { use_channel0: "rgba" } },
        "texture": { type: "texture", params: { use_channel0: "rgba" } },
        "fisheye-lens": { type: "fisheye-lens", params: { use_channel0: "rgba" } }
    };

    const ORIGINAL_SEED_TEXTURE = {
        "texture": { layerId: ORIGINAL_LAYER_ID, controlName: "texture" }
    };

    /**
     * Turn a registered template into a preset: metadata (or slide defaults) plus a fresh graph copy.
     *
     * @param {string} key - Template key.
     * @param {object} graph - Template graph config; a fresh copy from the registry.
     * @returns {object} Preset.
     */
    function toPreset(key, graph) {
        const meta = PRESET_META[key] || {};

        return {
            id: key,
            label: meta.title || key,
            title: meta.title || key,
            blurb: meta.blurb || describeGraph(graph),
            description: describeGraph(graph),
            sources: meta.sources || [SLIDE],
            tiledImages: meta.tiledImages || [0],
            view: meta.view || null,
            note: meta.note || "",
            seedTexture: meta.seedTexture || null,
            original: ORIGINAL_LAYERS[key] || null,
            originalSeedTexture: ORIGINAL_SEED_TEXTURE[key] || null,
            graph: graph
        };
    }

    function describeGraph(graph) {
        const nodes = Object.values((graph && graph.nodes) || {});
        const names = nodes.map((node) => {
            const NodeClass = NODE_CLASSES.get(node.type);
            return NodeClass ? NodeClass.displayName() : String(node.type);
        });

        return `Graph template with nodes: ${names.join(", ")}. Output: ${graph && graph.output}.`;
    }

    function getShaderPresets() {
        return GRAPH_TEMPLATES.availableKeys().map((key) => toPreset(key, GRAPH_TEMPLATES.get(key)));
    }

    function getShaderPreset(id) {
        const graph = GRAPH_TEMPLATES.get(id);
        return graph ? toPreset(id, graph) : undefined;
    }

    function getDefaultShaderPreset() {
        return getShaderPreset(DEFAULT_PRESET_ID) || getShaderPresets()[0];
    }

    // ------------------------------------------------------------------- state

    const state = {
        preset: null,       // selected preset (template key + metadata)
        graph: null,        // live modular graph: the preset's, or the last one applied from the editor
        edited: false,      // whether the live graph came from the editor
        diagnostics: null   // DiagnosticBag shown under the modular viewer
    };

    /**
     * One viewer column. `buildConfig` returns the exact config for the drawer, or null when
     * the pane has nothing to show for the current preset.
     */
    function createPane(id, buildConfig, seedTextureOf, emptyMessage, needsInteraction) {
        return {
            id: id,
            buildConfig: buildConfig,
            seedTextureOf: seedTextureOf,
            emptyMessage: emptyMessage,
            needsInteraction: needsInteraction,
            interactive: false,     // whether the current viewer forwards pointer state
            viewer: null,
            interactionBridgeCleanup: null,
            interactionContextMenuGuard: null,
            viewportLinkCleanup: null,
            dom: {}
        };
    }

    const originalPane = createPane(
        "original",
        () => buildOriginalLayerConfig(),
        (preset) => preset.originalSeedTexture,
        () => `No original ShaderLayer to compare with: the "${state.preset.id}" template has no single built-in layer equivalent.`,
        () => layerNeedsInteraction(state.preset && state.preset.original && state.preset.original.type)
    );

    const modularPane = createPane(
        "modular",
        () => buildLayerConfig(),
        (preset) => preset.seedTexture,
        () => "The modular layer has no graph to show.",
        () => graphNeedsInteraction(state.graph)
    );

    function otherPane(pane) {
        return pane === originalPane ? modularPane : originalPane;
    }

    // ------------------------------------------------------------ interaction

    /**
     * Whether a ShaderLayer type declares `static requiresInteraction()`, as in the gallery.
     *
     * @param {string} [type] - ShaderLayer type.
     * @returns {boolean}
     */
    function layerNeedsInteraction(type) {
        const Klass = type ? $.FlexRenderer.ShaderLayerRegistry.get(type) : null;
        return !!Klass && typeof Klass.requiresInteraction === "function" && Klass.requiresInteraction() === true;
    }

    /**
     * Whether any node in a graph reads pointer state, i.e. its class declares
     * `static requiresInteraction()` returning true (the same convention as ShaderLayers).
     *
     * @param {object} [graph] - Graph config.
     * @returns {boolean}
     */
    function graphNeedsInteraction(graph) {
        return true;
    }

    const panes = [originalPane, modularPane];

    let slideInfo = null;
    let nodeGraphEditor = null;
    let annotationTextureUrl = null;
    const presetInputs = new Map();

    const dom = {};

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text !== undefined) {
            node.textContent = text;
        }
        return node;
    }

    function cloneJson(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function escapeHtml(value) {
        return String(value === undefined || value === null ? "" : value)
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }

    // ----------------------------------------------------------------- config

    /**
     * The exact config handed to the drawer, and shown in the config JSON panel.
     *
     * `cache: {}` drops control values stored for the previous graph, so control defaults
     * edited in the node graph editor take effect when applied.
     */
    function buildLayerConfig() {
        return {
            [LAYER_ID]: {
                name: state.preset.title,
                type: "modular",
                tiledImages: state.preset.tiledImages.slice(),
                graph: cloneJson(state.graph),
                cache: {}
            }
        };
    }

    /**
     * The original ShaderLayer config for the selected preset, or null when there is none
     * (or its layer type is not registered). An entry with `config` is a whole layer config
     * (e.g. a group) and is used as given; otherwise it is one layer type with its params.
     */
    function buildOriginalLayerConfig() {
        const original = state.preset && state.preset.original;

        if (!original || !$.FlexRenderer.ShaderLayerRegistry.get(original.type)) {
            return null;
        }

        if (original.config) {
            return {
                [ORIGINAL_LAYER_ID]: $.extend(
                    { name: `${state.preset.title} (${original.type})` },
                    cloneJson(original.config)
                )
            };
        }

        return {
            [ORIGINAL_LAYER_ID]: {
                name: `${state.preset.title} (${original.type})`,
                type: original.type,
                tiledImages: state.preset.tiledImages.slice(),
                params: cloneJson(original.params || {})
            }
        };
    }

    function applyConfig(pane) {
        if (!pane.viewer || !pane.viewer.drawer) {
            return;
        }

        const config = pane.buildConfig();
        pane.viewer.drawer.overrideConfigureAll(cloneJson(config), Object.keys(config));
        refreshConfigJson(pane);
    }

    function analyzeGraphConfig(graphConfig) {
        const analysis = $.FlexRenderer.ShaderNodeGraph.analyzeConfig(graphConfig);

        return {
            graph: graphConfig,
            analysis: analysis.result,
            diagnostics: analysis.diagnostics
        };
    }

    // ------------------------------------------------------------------ viewer

    function resolveSources(entries) {
        return entries.map((entry) => {
            const spec = (entry && entry.crisp) ? entry : { tileSource: entry, crisp: false };

            if (spec.tileSource === SLIDE) {
                return { tileSource: slideInfo.tileSource, crisp: spec.crisp };
            }

            // Synthetic sources adopt the real slide's dimensions when there is one, so
            // overlays stay registered with it.
            const tileSource = slideInfo.geometry ?
                $.extend({}, spec.tileSource, slideInfo.geometry) :
                spec.tileSource;

            return { tileSource: tileSource, crisp: spec.crisp };
        });
    }

    function fitPresetView(viewer, preset) {
        if (!preset.view) {
            return;
        }

        // Viewport coordinates are in image-width units; clamp the square framings to the
        // actual image height so they cannot land mostly outside a non-square slide.
        const imageAspect = slideInfo.geometry ?
            slideInfo.geometry.height / slideInfo.geometry.width :
            1;
        const size = Math.min(preset.view.size, 1, imageAspect);
        const x = Math.min(Math.max(preset.view.x, 0), Math.max(0, 1 - size));
        const y = Math.min(Math.max(preset.view.y, 0), Math.max(0, imageAspect - size));

        viewer.viewport.fitBounds(new $.Rect(x, y, size, size), true);  // eslint-disable-line new-cap
    }

    function interactionButtons(event) {
        if (typeof event.buttons === "number") {
            return event.buttons;
        }
        return event.button === 0 ? 1 : event.button === 1 ? 4 : event.button === 2 ? 2 : 0;
    }

    function interactionButton(event) {
        return event.button === 0 ? 1 : event.button === 1 ? 4 : event.button === 2 ? 2 : 0;
    }

    // The drawer normally installs this bridge itself. Like the gallery, the demo also
    // listens at the viewport boundary because OpenSeadragon can consume canvas pointer
    // events before the drawer target sees them.
    function installInteractionBridge(pane, viewer) {
        const drawer = viewer.drawer;
        if (!drawer || typeof drawer.setInteractionState !== "function") {
            return;
        }

        let dragging = false;
        const point = (event) => typeof drawer.clientPointToFramebufferPx === "function" ?
            drawer.clientPointToFramebufferPx(event) :
            { x: 0, y: 0 };
        const setState = (interaction, reason) => drawer.setInteractionState(interaction, {
            notify: false,
            reason: reason
        });
        const events = [];
        const add = (type, handler) => {
            pane.dom.viewport.addEventListener(type, handler, true);
            events.push([type, handler]);
        };

        add("pointerenter", (event) => setState({
            enabled: true, pointerInside: true, pointerPositionPx: point(event),
            activeButtons: interactionButtons(event)
        }, "demo-pointerenter"));

        add("pointermove", (event) => {
            const p = point(event);
            const interaction = {
                enabled: true, pointerInside: true, pointerPositionPx: p,
                activeButtons: interactionButtons(event)
            };
            if (dragging) {
                interaction.dragCurrentPositionPx = p;
            }
            setState(interaction, "demo-pointermove");
        });

        add("pointerdown", (event) => {
            const p = point(event);
            const buttons = interactionButtons(event);
            dragging = true;
            setState({
                enabled: true, pointerInside: true, pointerPositionPx: p,
                activeButtons: buttons, dragActive: true,
                dragStartPositionPx: p, dragCurrentPositionPx: p, dragButtons: buttons
            }, "demo-pointerdown");
        });

        add("pointerup", (event) => {
            const p = point(event);
            const previous = typeof drawer.getInteractionState === "function" ?
                drawer.getInteractionState() : {};
            const completed = dragging || previous.dragActive;
            dragging = false;
            setState({
                enabled: true, pointerInside: true, pointerPositionPx: p,
                activeButtons: interactionButtons(event), dragActive: false,
                dragCurrentPositionPx: p, dragEndPositionPx: p,
                dragSerial: completed ? (previous.dragSerial || 0) + 1 : previous.dragSerial
            }, "demo-pointerup");
        });

        const leave = () => {
            dragging = false;
            setState({ pointerInside: false, activeButtons: 0, dragActive: false }, "demo-pointerleave");
        };
        add("pointerleave", leave);
        add("pointercancel", leave);

        add("click", (event) => {
            const previous = typeof drawer.getInteractionState === "function" ?
                drawer.getInteractionState() : {};
            const p = point(event);
            setState({
                enabled: true, pointerInside: true, pointerPositionPx: p,
                lastClickPositionPx: p, lastClickButtons: interactionButton(event),
                clickSerial: (previous.clickSerial || 0) + 1
            }, "demo-click");
        });

        pane.interactionBridgeCleanup = () => {
            events.forEach(([type, handler]) => pane.dom.viewport.removeEventListener(type, handler, true));
        };
    }

    function mountControls(pane, shaderLayer, shaderConfig) {
        if (!shaderLayer || typeof shaderLayer.htmlControls !== "function") {
            return;
        }

        const block = el("div", "shader-block");
        block.appendChild(el("h4", null, shaderConfig.name || shaderConfig.type || "layer"));
        if (shaderLayer.error) {
            block.appendChild(el("div", "note", String(shaderLayer.error)));
        }
        const body = el("div");
        body.innerHTML = shaderLayer.htmlControls();
        block.appendChild(body);
        pane.dom.controls.appendChild(block);
    }

    function teardownViewer(pane, message) {
        if (pane.viewer) {
            try {
                pane.viewer.destroy();
            } catch (e) {
                console.warn(`modular demo: ${pane.id} viewer teardown failed`, e);
            }
        }

        pane.viewer = null;
        if (pane.interactionBridgeCleanup) {
            pane.interactionBridgeCleanup();
            pane.interactionBridgeCleanup = null;
        }
        if (pane.interactionContextMenuGuard) {
            pane.dom.viewport.removeEventListener("contextmenu", pane.interactionContextMenuGuard, true);
            pane.interactionContextMenuGuard = null;
        }
        if (pane.viewportLinkCleanup) {
            pane.viewportLinkCleanup();
            pane.viewportLinkCleanup = null;
        }
        pane.interactive = false;
        pane.dom.controls.innerHTML = "";
        pane.dom.viewport.innerHTML = "";
        pane.dom.viewport.appendChild(el("div", "placeholder", message || "building…"));
    }

    // ------------------------------------------------------------- linked views

    /**
     * The pane whose viewer the user last acted on; only its view changes propagate.
     *
     * @type {?object}
     */
    let viewportLeader = null;

    /**
     * Make the other pane's viewer follow this one.
     *
     * Only the leader propagates, and it sends its *current* (animated) zoom and centre every
     * frame, applied immediately: the follower then plays the leader's animation frame by
     * frame, and never writes back. Writing back (or sending target values) would snap the
     * leader to the end of its own animation on every frame and cut zoom and fling short.
     *
     * Leadership changes only on real input (not on hover), so momentum after a drag keeps
     * propagating until the user acts in the other viewer. Both viewers open the same
     * sources in same-sized viewports, so their viewport coordinates correspond.
     */
    function linkViewport(pane) {
        const viewer = pane.viewer;
        const claim = () => {
            viewportLeader = pane;
        };
        const inputs = ["pointerdown", "wheel", "keydown"];

        inputs.forEach((type) => pane.dom.viewport.addEventListener(type, claim, true));
        pane.viewportLinkCleanup = () => {
            inputs.forEach((type) => pane.dom.viewport.removeEventListener(type, claim, true));
        };

        viewer.addHandler("viewport-change", () => {
            if (viewportLeader !== pane) {
                return;
            }

            const other = otherPane(pane);

            if (!other.viewer || !other.viewer.viewport) {
                return;
            }

            other.viewer.viewport.zoomTo(viewer.viewport.getZoom(true), null, true);
            other.viewer.viewport.panTo(viewer.viewport.getCenter(true), true);
        });
    }

    /**
     * Build one pane's viewer for the selected preset: its sources, framing and live config.
     *
     * As in the gallery, pointer forwarding is enabled only when the pane's layer (or a node
     * of its graph) reads pointer state; viewerInputCaptureMode "none" keeps pan and zoom.
     *
     * @param {object} pane - Pane to build.
     * @param {object} [options]
     * @param {object} [options.keepBounds] - Viewport bounds to restore instead of the preset framing.
     */
    function buildViewer(pane, options = {}) {
        const preset = state.preset;
        const config = pane.buildConfig();
        const needsInteraction = pane.needsInteraction();

        if (!config) {
            teardownViewer(pane, pane.emptyMessage());
            refreshConfigJson(pane);
            return;
        }

        teardownViewer(pane);

        const sources = resolveSources(preset.sources);

        pane.dom.viewport.innerHTML = "";

        const viewer = pane.viewer = OpenSeadragon({  // eslint-disable-line new-cap
            element: pane.dom.viewport,
            prefixUrl: "../../openseadragon/images/",
            drawer: "flex-renderer",
            drawerOptions: {
                "flex-renderer": {
                    debug: false,
                    webGLPreferredVersion: "2.0",
                    sharedContextKey: SHARED_CONTEXT_KEY,
                    interaction: needsInteraction ? {
                        enabled: true,
                        preventContextMenu: true,
                        // Keep normal pan/zoom available; pointer events are still forwarded.
                        viewerInputCaptureMode: "none"
                    } : false,
                    htmlHandler: (shaderLayer, shaderConfig) => mountControls(pane, shaderLayer, shaderConfig),
                    htmlReset: () => {
                        pane.dom.controls.innerHTML = "";
                    }
                }
            },
            crossOriginPolicy: "Anonymous",
            ajaxWithCredentials: false,
            showNavigator: false,
            showNavigationControl: false,
            blendTime: 0,
            minZoomImageRatio: 0.4,
            maxZoomPixelRatio: 12,
            smoothTileEdgesMinZoom: 1.1,
            visibilityRatio: 0.8
        });

        sources.forEach((source, index) => {
            viewer.addTiledImage({
                tileSource: source.tileSource,
                success: (event) => {
                    if (source.crisp && event.item) {
                        // Class maps must not be interpolated between classes.
                        viewer.drawer.setTiledImageSmoothingEnabled(event.item, false);
                    }
                    // Frame once, off the first image: home bounds exist only after it opens.
                    if (index === 0) {
                        if (options.keepBounds) {
                            viewer.viewport.fitBounds(options.keepBounds, true);
                        } else {
                            fitPresetView(viewer, preset);
                        }
                    }
                }
            });
        });

        if (needsInteraction) {
            // Browser-level fallback, even if a viewer stops propagation before the drawer's
            // own contextmenu listener sees the event.
            const contextMenuGuard = (event) => event.preventDefault();
            pane.interactionContextMenuGuard = contextMenuGuard;
            pane.dom.viewport.addEventListener("contextmenu", contextMenuGuard, true);
            installInteractionBridge(pane, viewer);
        }
        pane.interactive = needsInteraction;
        linkViewport(pane);

        applyConfig(pane);

        const seed = pane.seedTextureOf(preset);
        if (seed) {
            seedTextureControl(pane, seed);
        }
    }

    /**
     * Push a generated image into the atlas the texture node samples.
     *
     * The atlas starts empty and is normally filled by the control's own file input; the
     * layer exists only once the second pass has been built, hence the retry.
     */
    function seedTextureControl(pane, spec, attempt = 0) {
        const viewer = pane.viewer;
        if (!viewer || attempt > 60) {
            return;
        }

        const renderer = viewer.drawer && viewer.drawer.renderer;
        const layer = renderer && typeof renderer.getShaderLayer === "function" ?
            renderer.getShaderLayer(spec.layerId) :
            null;
        const control = layer && layer[spec.controlName];

        if (!control || !control.atlas) {
            requestAnimationFrame(() => seedTextureControl(pane, spec, attempt + 1));
            return;
        }

        if (control.raw >= 0) {
            return;
        }

        if (!annotationTextureUrl) {
            annotationTextureUrl = makeAnnotationTexture();
        }

        const image = new Image();
        image.onload = () => {
            if (pane.viewer !== viewer) {
                return;   // the preset changed while the image was loading
            }
            try {
                const textureId = control.atlas.addImage(image, {
                    width: image.naturalWidth,
                    height: image.naturalHeight
                });
                control.atlas._commitUploads();
                control.set(textureId);
                if (control.owner && typeof control.owner.invalidate === "function") {
                    control.owner.invalidate();
                }
                viewer.forceRedraw();
            } catch (e) {
                console.warn("modular demo: could not seed the texture atlas; use the upload control instead", e);
            }
        };
        image.src = annotationTextureUrl;
    }

    // -------------------------------------------------------------------- card

    function renderGraphDiagnostics(diagnostics) {
        if (!diagnostics || !diagnostics.size) {
            return { level: null, html: "" };
        }

        let level = "info";
        if (diagnostics.hasWarnings) {
            level = "warning";
        }
        if (diagnostics.hasErrors) {
            level = "error";
        }

        const rows = diagnostics.items.map((diagnostic) => `
            <li><code>${escapeHtml(diagnostic.code || "diagnostic")}</code> — ${escapeHtml(diagnostic.message || "Graph diagnostic.")}</li>
        `).join("");

        return {
            level: level,
            html: `<div class="diagnostics__title">Graph configuration diagnostics</div><ul>${rows}</ul>`
        };
    }

    function refreshConfigJson(pane) {
        if (!pane.dom.config.classList.contains("open") || !state.preset) {
            return;
        }

        const config = pane.buildConfig();
        pane.dom.config.textContent = config ?
            JSON.stringify(config, null, 2) :
            pane.emptyMessage();
    }

    function renderCards() {
        const preset = state.preset;

        // Shared preset banner.
        dom.presetTitle.textContent = state.edited ? `${preset.title} — edited` : preset.title;
        dom.presetBlurb.textContent = state.edited ?
            `${preset.blurb} The modular viewer shows the graph applied from the node graph editor; click the preset again to restore it.` :
            preset.blurb;
        dom.presetNote.textContent = preset.note;

        // Original ShaderLayer card.
        const original = buildOriginalLayerConfig();
        originalPane.dom.types.textContent = "";
        if (original) {
            const layer = original[ORIGINAL_LAYER_ID];
            const nested = Object.values(layer.shaders || {}).map((shader) => shader.type);
            [...new Set([layer.type, ...nested])].forEach((type) => originalPane.dom.types.appendChild(el("code", null, type)));
        }

        // Modular ShaderLayer card.
        modularPane.dom.title.textContent = state.edited ? "Modular ShaderLayer — edited" : "Modular ShaderLayer";

        const nodeTypes = [...new Set(Object.values((state.graph && state.graph.nodes) || {}).map((node) => node.type))];
        modularPane.dom.types.textContent = "";
        ["modular", ...nodeTypes].forEach((type) => modularPane.dom.types.appendChild(el("code", null, type)));

        const diagnostics = renderGraphDiagnostics(state.diagnostics);
        modularPane.dom.diagnostics.className = diagnostics.level ? `diagnostics diagnostics--${diagnostics.level}` : "diagnostics";
        modularPane.dom.diagnostics.innerHTML = diagnostics.html;

        panes.forEach(refreshConfigJson);
        refreshPresetPicker();
    }

    // ---------------------------------------------------------- preset picker

    function mountPresetPicker() {
        dom.presetList.textContent = "";
        presetInputs.clear();

        for (const preset of getShaderPresets()) {
            const label = el("label");
            label.title = preset.description;

            const input = document.createElement("input");
            input.type = "radio";
            input.name = "preset";
            input.value = preset.id;
            // `click`, not `change`: clicking the active preset again restores its template.
            input.addEventListener("click", () => selectPreset(preset.id));

            label.appendChild(input);
            label.appendChild(document.createTextNode(preset.label));
            dom.presetList.appendChild(label);
            presetInputs.set(preset.id, input);
        }

        document.querySelector("#preset-pill b").textContent =
            `${presetInputs.size} templates / ${NODE_CLASSES.availableTypes().length} node types`;
    }

    function refreshPresetPicker() {
        presetInputs.forEach((input, id) => {
            const active = !!state.preset && id === state.preset.id;
            input.checked = active;
            input.parentElement.classList.toggle("active", active);
            input.parentElement.classList.toggle("edited", active && state.edited);
        });

        dom.summary.textContent = state.preset ?
            `${state.preset.title}${state.edited ? " (edited in the node graph editor)" : ""}` :
            "—";
    }

    /**
     * Show one preset in both viewers: the original ShaderLayer and the template graph (a
     * fresh registry copy), with the preset's data and framing; the node graph editor loads
     * the same graph as its draft and reset baseline.
     *
     * A template that fails analysis changes nothing; its diagnostics are shown instead.
     *
     * @param {string} presetId - Template key.
     */
    function selectPreset(presetId) {
        const preset = getShaderPreset(presetId);
        if (!preset) {
            return;
        }

        const result = analyzeGraphConfig(preset.graph);
        $.FlexRenderer.logDiagnostics(result.diagnostics);

        if (result.diagnostics.hasErrors) {
            state.diagnostics = result.diagnostics;
            if (state.preset) {
                renderCards();   // keeps the previous selection checked
            }
            return;
        }

        state.preset = preset;
        state.graph = preset.graph;
        state.edited = false;
        state.diagnostics = result.diagnostics;

        viewportLeader = null;
        panes.forEach((pane) => buildViewer(pane));
        renderCards();
        syncEditorFromLiveGraph("select-preset");
    }

    // ------------------------------------------------------- node graph editor

    function setEditorStatus(message, kind = "info") {
        dom.editorStatus.className = "editor-status" + (kind === "ok" || kind === "error" ? ` editor-status--${kind}` : "");
        dom.editorStatus.textContent = message;
    }

    function mountEditor() {
        try {
            nodeGraphEditor = new $.FlexRenderer.ShaderNodeGraphEditor(dom.editorContainer, {
                height: EDITOR_HEIGHT,
                onDraftChange: () => {
                    setEditorStatus("Draft changed. Apply it to update the modular viewer.", "info");
                },
                onDiagnosticsChange: (event) => {
                    const diagnostics = (event.diagnostics && event.diagnostics.items) || [];
                    const errorCount = diagnostics.filter((d) => d.severity === "error").length;
                    if (errorCount) {
                        setEditorStatus(`${errorCount} graph error(s) in the draft. Fix them before applying.`, "error");
                    }
                },
                onApplyFailed: (result) => {
                    const diagnostics = (result.diagnostics && result.diagnostics.items) || [];
                    const errorCount = diagnostics.filter((d) => d.severity === "error").length;
                    setEditorStatus(`Apply failed with ${errorCount} error(s); the modular viewer keeps the live graph.`, "error");
                }
            });
        } catch (e) {
            nodeGraphEditor = null;
            console.error("modular demo: node graph editor unavailable", e);
            setEditorStatus(`Node graph editor unavailable: ${e && e.message ? e.message : e}`, "error");
            return;
        }

        dom.editorApply.addEventListener("click", applyEditorDraft);
        dom.editorReset.addEventListener("click", resetEditorDraft);
        window.addEventListener("resize", () => nodeGraphEditor && nodeGraphEditor.resize());

        setEditorStatus("Node graph editor ready.", "ok");
    }

    /**
     * Load the live graph into the editor as both draft and reset/apply baseline.
     *
     * @param {string} reason - Reason passed to the editor's draft-change event.
     */
    function syncEditorFromLiveGraph(reason) {
        if (!nodeGraphEditor || !state.graph) {
            return;
        }

        nodeGraphEditor.setDraftGraphConfig(cloneJson(state.graph), {
            updateSource: true,
            reason: reason
        });
        nodeGraphEditor.resize();

        // setDraftGraphConfig raises draft-change, whose handler reports an unapplied draft;
        // this draft *is* the live graph.
        setEditorStatus("Editor loaded the live graph.", "ok");
    }

    /**
     * Apply a valid editor draft to the modular viewer; the preset's template and the
     * original viewer are never touched.
     */
    function applyEditorDraft() {
        if (!nodeGraphEditor) {
            return;
        }

        const result = nodeGraphEditor.apply();

        if (!result.ok) {
            return;   // onApplyFailed reports it; the modular viewer keeps the live graph
        }

        state.graph = cloneJson(result.graphConfig);
        state.edited = true;
        state.diagnostics = result.diagnostics;

        if (modularPane.viewer && modularPane.needsInteraction() !== modularPane.interactive) {
            // Pointer forwarding is fixed when the viewer is created: rebuild, keeping the view.
            const bounds = modularPane.viewer.viewport.getBounds(true);
            buildViewer(modularPane, { keepBounds: bounds });
        } else {
            applyConfig(modularPane);
        }

        renderCards();
        setEditorStatus("Draft applied to the modular viewer.", "ok");
    }

    function resetEditorDraft() {
        syncEditorFromLiveGraph("reset-editor-draft");
        setEditorStatus("Draft reset to the live graph.", "ok");
    }

    // ----------------------------------------------------------------- page setup

    const NOUISLIDER_JS = "https://cdnjs.cloudflare.com/ajax/libs/noUiSlider/15.8.1/nouislider.min.js";
    const NOUISLIDER_CSS = "https://cdnjs.cloudflare.com/ajax/libs/noUiSlider/15.8.1/nouislider.css";

    /**
     * Pull in noUiSlider, which the `advanced_slider` control needs.
     *
     * Not a <script> tag in the head: a CDN that hangs would then hold up the whole page
     * instead of costing one control type. Resolves either way.
     */
    function loadNoUiSlider() {
        return new Promise((resolve) => {
            if (window.noUiSlider) {
                resolve(true);
                return;
            }

            let settled = false;
            const finish = (ok) => {
                if (!settled) {
                    settled = true;
                    resolve(ok && !!window.noUiSlider);
                }
            };

            const link = document.createElement("link");
            link.rel = "stylesheet";
            link.href = NOUISLIDER_CSS;
            document.head.appendChild(link);

            const script = document.createElement("script");
            script.src = NOUISLIDER_JS;
            script.onload = () => finish(true);
            script.onerror = () => finish(false);
            document.head.appendChild(script);

            setTimeout(() => finish(false), 6000);
        });
    }

    function bindPaneDom(pane) {
        const byId = (suffix) => document.getElementById(`${pane.id}-${suffix}`);

        pane.dom.title = document.getElementById(`${pane.id}-title`);
        pane.dom.types = byId("types");
        pane.dom.viewport = byId("viewport");
        pane.dom.controls = byId("controls");
        pane.dom.config = byId("config");
        pane.dom.diagnostics = byId("diagnostics");

        byId("toggle-controls").addEventListener("click", () => {
            pane.dom.controls.classList.toggle("open");
        });

        byId("toggle-config").addEventListener("click", () => {
            pane.dom.config.classList.toggle("open");
            refreshConfigJson(pane);
        });
    }

    function bindDom() {
        dom.presetList = document.getElementById("preset-list");
        dom.summary = document.getElementById("selection-summary");
        dom.presetTitle = document.getElementById("preset-title");
        dom.presetBlurb = document.getElementById("preset-blurb");
        dom.presetNote = document.getElementById("preset-note");
        dom.editorContainer = document.getElementById("editor-container");
        dom.editorStatus = document.getElementById("editor-status");
        dom.editorApply = document.getElementById("editor-apply");
        dom.editorReset = document.getElementById("editor-reset");

        panes.forEach(bindPaneDom);
    }

    async function main() {
        bindDom();

        const [slide, sliders] = await Promise.all([
            SP.resolveSlideSource(),
            loadNoUiSlider()
        ]);
        slideInfo = slide;

        const sliderPill = document.getElementById("slider-pill");
        if (!sliders) {
            sliderPill.hidden = false;
            sliderPill.classList.add("synthetic");
            sliderPill.innerHTML = "break sliders: <b>noUiSlider unavailable</b>";
        }

        const slidePill = document.getElementById("slide-pill");
        slidePill.classList.add(slideInfo.real ? "real" : "synthetic");
        slidePill.innerHTML = `slide: <b>${escapeHtml(slideInfo.label)}</b>`;

        mountPresetPicker();
        mountEditor();

        const preset = getDefaultShaderPreset();
        if (preset) {
            selectPreset(preset.id);
        }
    }

    /**
     * Debug helpers for manual verification from the browser console.
     */
    window.modularShaderLayerDemo = {
        get originalViewer() {
            return originalPane.viewer;
        },
        get modularViewer() {
            return modularPane.viewer;
        },
        get preset() {
            return state.preset;
        },
        get liveGraph() {
            return state.graph ? cloneJson(state.graph) : null;
        },
        get shaderPresets() {
            return getShaderPresets();
        },
        selectPreset,
        buildLayerConfig,
        buildOriginalLayerConfig,
        analyzeGraphConfig,
        applyEditorDraft,
        resetEditorDraft,
        getNodeGraphEditor: () => nodeGraphEditor,
        cloneJson
    };

    main().catch((e) => {
        console.error("modular demo: setup failed", e);
        setEditorStatus(`Setup failed: ${e && e.message ? e.message : e}`, "error");
    });

})(OpenSeadragon);
