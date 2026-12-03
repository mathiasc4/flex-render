(function($) {
/**
 * Grid nodes.
 *
 * Both nodes place an axis-aligned grid in image-source pixel coordinates, anchored to the
 * owning layer's bound tiledImage through the drawer-provided `pixelSize` (CSS px per image
 * px), `devicePixelScale` (framebuffer px per CSS px) and `imageOriginPx` uniforms, so the
 * grid pans/zooms with the slide. With no binding pixelSize defaults to 1 and the grid
 * degrades into screen-pixel space.
 *
 * - `grid` draws the grid lines.
 * - `grid-fade` fades the interior of each cell of an incoming color, keeping an opaque
 *   band along cell boundaries (the former "gridheatmap" layer is colormap -> grid-fade).
 *
 * range_input controls arrive normalized to [0, 1] (SimpleUIControl normalizes range/number
 * values before upload), so they are denormalized via mix(min, max, sample).
 */

const toFloat = (n) => $.FlexRenderer.ShaderLayer.toShaderFloatString(n, 0, 5);

/**
 * GLSL expression denormalizing a range-like control back to its declared [min, max].
 */
function denormalized(control) {
    return `mix(${toFloat(control.params.min)}, ${toFloat(control.params.max)}, ${control.sample()})`;
}

/**
 * Statements computing the distance (in framebuffer px) from the fragment to the nearest
 * cell boundary of an image-anchored grid.
 *
 * @param {function(string): string} n - Unique-name helper.
 * @param {{cellX: string, cellY: string, offsetX: string, offsetY: string, adaptiveLod: string}} expr - GLSL expressions.
 * @returns {{statements: string, cellX: string, cellY: string, dps: string, scaleFb: string, edgeDistFb: string}}
 */
function gridGeometry(n, expr) {
    const names = {
        cellX: n("cell_x"),
        cellY: n("cell_y"),
        offsetX: n("offset_x"),
        offsetY: n("offset_y"),
        scale: n("scale"),
        dps: n("dps"),
        scaleFb: n("scale_fb"),
        lodMult: n("lod_mult"),
        imgCoord: n("img_coord"),
        modX: n("mod_x"),
        modY: n("mod_y"),
        dx: n("dx"),
        dy: n("dy"),
        edgeDistFb: n("edge_dist_fb"),
    };

    const statements = `
float ${names.cellX} = max(${expr.cellX}, 1.0);
float ${names.cellY} = max(${expr.cellY}, 1.0);
float ${names.offsetX} = ${expr.offsetX};
float ${names.offsetY} = ${expr.offsetY};
float ${names.scale} = max(pixelSize, 1e-6);                 // CSS px per image px
vec2 ${names.dps} = max(devicePixelScale, vec2(1e-6));       // framebuffer px per CSS px, per axis
vec2 ${names.scaleFb} = ${names.scale} * ${names.dps};       // framebuffer px per image px

// Symmetric LOD: snap cell size to a power of two so the on-screen cell stays in [1x, 2x)
// of the configured size. Deliberately on the CSS scale, not the framebuffer one: the
// threshold is perceptual, so a HiDPI display must merge/subdivide at the same zoom.
if (${expr.adaptiveLod}) {
    float ${names.lodMult} = exp2(-floor(log2(${names.scale})));
    ${names.cellX} *= ${names.lodMult};
    ${names.cellY} *= ${names.lodMult};
}

// gl_FragCoord and imageOriginPx are framebuffer px, so the divisor must be too.
vec2 ${names.imgCoord} = (gl_FragCoord.xy - imageOriginPx) / ${names.scaleFb} - vec2(${names.offsetX}, ${names.offsetY});

float ${names.modX} = mod(${names.imgCoord}.x, ${names.cellX});
float ${names.modY} = mod(${names.imgCoord}.y, ${names.cellY});
float ${names.dx} = min(${names.modX}, ${names.cellX} - ${names.modX});
float ${names.dy} = min(${names.modY}, ${names.cellY} - ${names.modY});

// Image-pixel distance to framebuffer px. A single number, so it takes the x scale by choice:
// the two components differ only by per-axis framebuffer rounding (~0.02%).
float ${names.edgeDistFb} = min(${names.dx}, ${names.dy}) * ${names.scaleFb}.x;
`;

    return {
        statements: statements,
        cellX: names.cellX,
        cellY: names.cellY,
        dps: names.dps,
        scaleFb: names.scaleFb,
        edgeDistFb: names.edgeDistFb,
    };
}

const OFFSET_CONTROLS = [
    ["offset_x", {
        default: { type: "range_input", default: 0, min: -8192, max: 8192, step: 1, title: "Offset X (image px): " },
        accepts: (type) => type === "float"
    }],
    ["offset_y", {
        default: { type: "range_input", default: 0, min: -8192, max: 8192, step: 1, title: "Offset Y (image px): " },
        accepts: (type) => type === "float"
    }],
];

$.FlexRenderer.ShaderNodeClassRegistry.register(
    class extends $.FlexRenderer.ShaderNode {
        static type() {
            return "grid";
        }

        static displayName() {
            return "Grid";
        }

        static description() {
            return "Configurable grid overlay anchored to the bound image. Cell sizes are in image pixels; line width is in CSS pixels, so lines stay readable at any zoom and devicePixelRatio.";
        }

        static paramSchemas() {
            return new Map([
                ["sourceIndex", {
                    title: "Source Index",
                    description: "Source used only as a coordinate anchor; it is never sampled.",
                    type: "integer",
                    minimum: 0,
                    default: 0,
                }],
            ]);
        }

        static controlDefinitions() {
            return new Map([
                ["color", {
                    default: { type: "color", default: "#ff0000", title: "Color: " },
                    accepts: (type) => type === "vec3"
                }],
                ["cell_x", {
                    default: { type: "range_input", default: 256, min: 1, max: 8192, step: 1, title: "Cell width (image px): " },
                    accepts: (type) => type === "float"
                }],
                ["cell_y", {
                    default: { type: "range_input", default: 256, min: 1, max: 8192, step: 1, title: "Cell height (image px): " },
                    accepts: (type) => type === "float"
                }],
                ...OFFSET_CONTROLS,
                ["line_width", {
                    default: { type: "range_input", default: 1, min: 0.5, max: 10, step: 0.5, title: "Line width (screen px): " },
                    accepts: (type) => type === "float"
                }],
                ["adaptive_lod", {
                    default: { type: "bool", default: true, title: "Adaptive LOD: " },
                    accepts: (type) => type === "bool"
                }],
            ]);
        }

        // Declares the anchor source with no sampled channels: it is bound, never sampled.
        static resolveSourceSlots(params) {
            return new Map([
                [params.sourceIndex, {
                    sampledChannels: new Set(),
                }],
            ]);
        }

        static resolveOutputPorts(params) {
            return new Map([
                ["color", {
                    type: "vec4",
                    description: "Grid color with alpha = line coverage."
                }],
            ]);
        }

        compile(context) {
            const n = (name) => context.uniqueName(this, name);
            const control = (name) => context.getControl(this, name);

            const geometry = gridGeometry(n, {
                cellX: denormalized(control("cell_x")),
                cellY: denormalized(control("cell_y")),
                offsetX: denormalized(control("offset_x")),
                offsetY: denormalized(control("offset_y")),
                adaptiveLod: control("adaptive_lod").sample(),
            });

            const halfWidth = n("half_width");
            const feather = n("feather");
            const onLine = n("on_line");
            const color = n("color");

            const statements = [geometry.statements + `
// line_width is CSS px; lift it to framebuffer px so apparent thickness matches on every display.
float ${halfWidth} = ${denormalized(control("line_width"))} * 0.5 * ${geometry.dps}.x;
float ${feather} = max(fwidth(${geometry.edgeDistFb}), 1e-4);
float ${onLine} = 1.0 - smoothstep(${halfWidth} - ${feather}, ${halfWidth} + ${feather}, ${geometry.edgeDistFb});

vec4 ${color} = vec4(${control("color").sample()}, ${onLine});
`];

            return {
                statements: statements,
                outputs: new Map([
                    ["color", { type: "vec4", expression: color }],
                ]),
            };
        }

        static outputDocs() {
            return [
                {
                    shape: new Map([
                        ["color", {
                            description: "Grid color with alpha = line coverage.",
                            types: [{ type: "vec4" }],
                        }],
                    ]),
                },
            ];
        }
    }
);

$.FlexRenderer.ShaderNodeClassRegistry.register(
    class extends $.FlexRenderer.ShaderNode {
        static type() {
            return "grid-fade";
        }

        static displayName() {
            return "Grid Fade";
        }

        static description() {
            return "Renders an incoming color as a grid of square cells whose interiors fade out with zoom, so the underlying tissue shows through; an opaque band of constant screen thickness is kept along every cell boundary. Cells at most solid_px on screen stay fully opaque.";
        }

        static paramSchemas() {
            return new Map();
        }

        static controlDefinitions() {
            return new Map([
                ["cell", {
                    default: { type: "range_input", default: 64, min: 1, max: 8192, step: 1, title: "Cell size (image px): " },
                    accepts: (type) => type === "float"
                }],
                ...OFFSET_CONTROLS,
                ["solid_px", {
                    default: { type: "range_input", default: 15, min: 2, max: 200, step: 1, title: "Solid until (screen px): " },
                    accepts: (type) => type === "float"
                }],
                ["boundary_px", {
                    default: { type: "range_input", default: 2, min: 0.5, max: 20, step: 0.5, title: "Boundary thickness (screen px): " },
                    accepts: (type) => type === "float"
                }],
                ["adaptive_lod", {
                    default: { type: "bool", default: false, title: "Adaptive LOD: " },
                    accepts: (type) => type === "bool"
                }],
            ]);
        }

        static resolveInputPorts(params) {
            return new Map([
                ["value", {
                    type: "vec4",
                    description: "Color to render through the fading grid."
                }],
            ]);
        }

        static resolveOutputPorts(params) {
            return new Map([
                ["color", {
                    type: "vec4",
                    description: "Input color with alpha multiplied by the cell fill alpha (1.0 on cell boundaries)."
                }],
            ]);
        }

        compile(context) {
            const n = (name) => context.uniqueName(this, name);
            const control = (name) => context.getControl(this, name);

            const cell = denormalized(control("cell"));
            const geometry = gridGeometry(n, {
                cellX: cell,
                cellY: cell,
                offsetX: denormalized(control("offset_x")),
                offsetY: denormalized(control("offset_y")),
                adaptiveLod: control("adaptive_lod").sample(),
            });

            const value = n("value");
            const cellFb = n("cell_fb");
            const solidPx = n("solid_px");
            const innerAlpha = n("inner_alpha");
            const boundaryPx = n("boundary_px");
            const feather = n("feather");
            const boundaryMask = n("boundary_mask");
            const fillAlpha = n("fill_alpha");
            const color = n("color");

            const statements = [`vec4 ${value} = ${context.getInput(this, "value")};` + geometry.statements + `
float ${cellFb} = ${geometry.cellX} * ${geometry.scaleFb}.x;  // on-screen cell size in framebuffer px

// Inner fill opacity: 1.0 while the cell is at most solid_px on screen, then decaying as the
// cell grows, so zooming in fades the interior. Continuous at the threshold.
// solid_px is CSS px; lift it to framebuffer px to match cellFb.
float ${solidPx} = max(${denormalized(control("solid_px"))}, 1e-6) * ${geometry.dps}.x;
float ${innerAlpha} = clamp(${solidPx} / max(${cellFb}, 1e-6), 0.0, 1.0);

// Opaque boundary frame of constant CSS thickness, independent of zoom and DPR.
float ${boundaryPx} = max(${denormalized(control("boundary_px"))}, 0.0) * ${geometry.dps}.x;
float ${feather} = max(fwidth(${geometry.edgeDistFb}), 1e-4);
float ${boundaryMask} = 1.0 - smoothstep(${boundaryPx} - ${feather}, ${boundaryPx} + ${feather}, ${geometry.edgeDistFb});

// Boundary stays at full alpha; interior uses the fading innerAlpha.
float ${fillAlpha} = mix(${innerAlpha}, 1.0, ${boundaryMask});

vec4 ${color} = vec4(${value}.rgb, ${value}.a * ${fillAlpha});
`];

            return {
                statements: statements,
                outputs: new Map([
                    ["color", { type: "vec4", expression: color }],
                ]),
            };
        }

        static inputDocs() {
            return [
                {
                    shape: new Map([
                        ["value", {
                            description: "Color to render through the fading grid.",
                            types: [{ type: "vec4" }],
                        }],
                    ]),
                },
            ];
        }

        static outputDocs() {
            return [
                {
                    shape: new Map([
                        ["color", {
                            description: "Input color with alpha multiplied by the cell fill alpha (1.0 on cell boundaries).",
                            types: [{ type: "vec4" }],
                        }],
                    ]),
                },
            ];
        }
    }
);

$.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("grid", {
    nodes: {
        grid: {
            type: "grid",
            params: { sourceIndex: 0 },
        },
    },
    output: "grid.color",
});

$.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry.register("grid_heatmap", {
    nodes: {
        src: {
            type: "sample",
            params: { sourceIndex: 0, channelIndexes: [0] },
        },
        colormap: {
            type: "colormap",
            inputs: { value: "src.value" },
        },
        fade: {
            type: "grid-fade",
            inputs: { value: "colormap.color" },
        },
    },
    output: "fade.color",
});

})(OpenSeadragon);
