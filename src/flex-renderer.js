(function($) {

    /**
     * @typedef {object} Diagnostic
     * @property {"error" | "warning" | "info"} severity - Diagnostic severity.
     * @property {string} code - Stable machine-readable diagnostic code.
     * @property {string} [message] - Optional human-readable diagnostic message.
     * @property {object} [details] - Optional additional diagnostic data.
     */

    /**
     * @typedef HTMLControlsHandler
     * Function that attaches HTML controls for ShaderLayer's controls to DOM.
     * @type function
     * @param {OpenSeadragon.FlexRenderer.ShaderLayer} [shaderLayer]
     * @param {ShaderLayerConfig} [shaderConfig]
     * @returns {String}
     */

    /**
     * @typedef {object} InspectorState
     * @property {boolean} enabled master switch for inspector logic
     * @property {"reveal-inside"|"reveal-outside"|"lens-zoom"} mode interaction mode
     * @property {{x: number, y: number}} centerPx inspector center in canvas pixel space
     * @property {number} radiusPx inspector radius in canvas pixels
     * @property {number} featherPx soft edge width in canvas pixels
     * @property {number} lensZoom magnification used by lens mode, clamped to >= 1
     * @property {number} shaderSplitIndex first shader slot affected by reveal modes
     */

    /**
     * @typedef {object} InspectorStateUpdateOptions
     * @property {boolean} [notify=true] emit the `inspector-change` event
     * @property {boolean} [redraw=true] request a redraw after the state change
     * @property {string} [reason="set-inspector-state"] semantic reason included in the emitted event
     */

    /**
     * Interaction state exposed to generated GPU programs.
     *
     * Position fields use physical renderer framebuffer pixels with bottom-left origin,
     * directly comparable to `gl_FragCoord.xy`.
     *
     * @typedef {object} InteractionStateInput
     * @property {boolean} [enabled] - Whether shader-visible interaction state is enabled.
     * @property {boolean} [pointerInside] - Whether the pointer is currently inside the interaction target.
     * @property {{x: number, y: number}} [pointerPositionPx] - Current pointer position.
     * @property {number} [activeButtons] - Current MouseEvent.buttons-compatible button bitmask.
     * @property {{x: number, y: number}} [lastClickPositionPx] - Last accepted click position.
     * @property {number} [lastClickButtons] - MouseEvent.buttons-compatible bitmask for the last click.
     * @property {number} [clickSerial] - Monotonic serial incremented for each accepted click.
     * @property {boolean} [dragActive] - Whether a drag is currently active.
     * @property {{x: number, y: number}} [dragStartPositionPx] - Start position of the current or last drag.
     * @property {{x: number, y: number}} [dragCurrentPositionPx] - Current drag position.
     * @property {{x: number, y: number}} [dragEndPositionPx] - End position of the last completed drag.
     * @property {number} [dragButtons] - MouseEvent.buttons-compatible bitmask associated with the drag.
     * @property {number} [dragSerial] - Monotonic serial incremented for each completed drag.
     */

    class InteractionState {
        /**
         * @param {InteractionStateInput} [input]
         */
        constructor(input = undefined) {
            const defaults = {
                enabled: false,
                pointerInside: false,
                pointerPositionPx: { x: 0, y: 0 },
                activeButtons: 0,
                lastClickPositionPx: { x: 0, y: 0 },
                lastClickButtons: 0,
                clickSerial: 0,
                dragActive: false,
                dragStartPositionPx: { x: 0, y: 0 },
                dragCurrentPositionPx: { x: 0, y: 0 },
                dragEndPositionPx: { x: 0, y: 0 },
                dragButtons: 0,
                dragSerial: 0,
            };

            const merged = input && typeof input === "object" ? $.extend(true, {}, defaults, input) : $.extend(true, {}, defaults);

            this.enabled = !!merged.enabled;
            this.pointerInside = !!merged.pointerInside;
            this.pointerPositionPx = this.constructor._normalizePosition(merged.pointerPositionPx);
            this.activeButtons = this.constructor._normalizeNonnegativeInteger(merged.activeButtons);
            this.lastClickPositionPx = this.constructor._normalizePosition(merged.lastClickPositionPx);
            this.lastClickButtons = this.constructor._normalizeNonnegativeInteger(merged.lastClickButtons);
            this.clickSerial = this.constructor._normalizeNonnegativeInteger(merged.clickSerial);
            this.dragActive = !!merged.dragActive;
            this.dragStartPositionPx = this.constructor._normalizePosition(merged.dragStartPositionPx);
            this.dragCurrentPositionPx = this.constructor._normalizePosition(merged.dragCurrentPositionPx);
            this.dragEndPositionPx = this.constructor._normalizePosition(merged.dragEndPositionPx);
            this.dragButtons = this.constructor._normalizeNonnegativeInteger(merged.dragButtons);
            this.dragSerial = this.constructor._normalizeNonnegativeInteger(merged.dragSerial);
        }

        /**
         * Check whether two interaction states are equal.
         *
         * @param {InteractionState} a
         * @param {InteractionState} b
         * @return {boolean}
         */
        static equals(a, b) {
            return a.enabled === b.enabled &&
                a.pointerInside === b.pointerInside &&
                this._arePositionsEqual(a.pointerPositionPx, b.pointerPositionPx) &&
                a.activeButtons === b.activeButtons &&
                this._arePositionsEqual(a.lastClickPositionPx, b.lastClickPositionPx) &&
                a.lastClickButtons === b.lastClickButtons &&
                a.clickSerial === b.clickSerial &&
                a.dragActive === b.dragActive &&
                this._arePositionsEqual(a.dragStartPositionPx, b.dragStartPositionPx) &&
                this._arePositionsEqual(a.dragCurrentPositionPx, b.dragCurrentPositionPx) &&
                this._arePositionsEqual(a.dragEndPositionPx, b.dragEndPositionPx) &&
                a.dragButtons === b.dragButtons &&
                a.dragSerial === b.dragSerial;
        }

        /**
         * @private
         * @param {*} value
         * @return {number}
         */
        static _normalizeNonnegativeInteger(value) {
            const number = Number(value);
            return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
        }

        /**
         * @private
         * @param {*} position
         * @return {{x: number, y: number}}
         */
        static _normalizePosition(position) {
            position = position || {};

            return {
                x: Number.isFinite(position.x) ? position.x : 0,
                y: Number.isFinite(position.y) ? position.y : 0,
            };
        }

        /**
         * @private
         * @param {{x: number, y: number}} a
         * @param {{x: number, y: number}} b
         * @return {boolean}
         */
        static _arePositionsEqual(a, b) {
            return a.x === b.x && a.y === b.y;
        }
    }

    /**
     * @typedef {Object} InteractionStateUpdateOptions
     * @property {boolean} [notify=true] emit the `interaction-change` event
     * @property {boolean} [redraw=true] request a redraw after the state change
     * @property {string} [reason="set-interaction-state"] semantic reason included in the emitted event
     */

    /**
     * @typedef {Object} SecondPassTextureOptions
     * @property {GLint|null} [framebuffer] optional framebuffer override for the final draw call
     * @property {Object|string} [target] backend-owned render target object or stable target key
     * @property {string} [targetKey] stable target key used when `target` is omitted
     * @property {number} [width] target width in physical pixels
     * @property {number} [height] target height in physical pixels
     * @property {number[]} [clearColor=[0, 0, 0, 0]] RGBA color used when rendering an empty second pass
     */

    /**
     * Renderer-ready first-pass raster tile data.
     *
     * @typedef {object} FPRenderRasterTile
     * @property {WebGLTexture[]} texture           [TEXTURE_2D]
     * @property {Float32Array} textureCoords
     * @property {Float32Array} transformMatrix
     * @property {"default"|"max"} [minificationFilter] per-tile override; unset inherits {@link FlexRenderer#getMinificationFilter}
     * //todo provide also opacity per tile?
     */

    /**
     * Texture preparation options shared by renderer backends.
     *
     * These options are renderer-neutral. They must not expose OpenSeadragon
     * objects or backend constants.
     *
     * @typedef {object} RasterTileTextureOptions
     * @property {boolean} [imageSmoothingEnabled=false] - Whether prepared textures should use linear filtering when supported.
     */

    /**
     * Renderer-neutral bitmap tile preparation options.
     *
     * `data` may be a browser image-like source such as a Blob, ImageBitmap,
     * HTMLImageElement, HTMLCanvasElement, CanvasRenderingContext2D, or
     * OffscreenCanvas. Backends decide which concrete source types they support.
     *
     * @typedef {object} PrepareBitmapTileOptions
     * @property {*} data - Bitmap-like source data to prepare.
     * @property {RasterTileTextureOptions} [textureOptions] - Texture preparation options.
     */

    /**
     * Typed array accepted as a GPU texture-set pack payload.
     *
     * @typedef {Uint8Array | Uint8ClampedArray | Uint16Array | Float32Array } GpuTextureSetPackData
     */

    /**
     * One packed texture layer in a GPU texture-set tile payload.
     *
     * The current WebGL2 implementation supports four formats:
     *
     * | format     | upload             | data view      | components/pack |
     * |------------|--------------------|----------------|-----------------|
     * | `RGBA8`    | RGBA/UNSIGNED_BYTE | `Uint8Array`   | 4               |
     * | `RGBA16F`  | RGBA/HALF_FLOAT    | `Uint16Array`  | 4               |
     * | `RG16F`    | RG/HALF_FLOAT      | `Uint16Array`  | 2               |
     * | `R16F`     | RED/HALF_FLOAT     | `Uint16Array`  | 1               |
     *
     * The narrow formats exist so a quantitative layer with one or two channels does not pay
     * for four: a cached `R16F` tile is a quarter of the `RGBA16F` one. This is the *tile*
     * format only -- the first-pass colour target still holds a full RGBA layer per pack.
     *
     * All packs of one tile must share a format, and `data.length` must be exactly
     * `width * height * componentsPerPack`.
     *
     * Sampling a narrow pack yields `(r, 0, 0, 1)` / `(r, g, 0, 1)`: the missing components are
     * a format fill, not payload, so unlike RGBA packs the alpha of a narrow pack never carries
     * data. Declare `channelCount` (or let it default) so shaders do not read into the fill.
     *
     * @typedef {object} GpuTextureSetPack
     * @property {"RGBA8"|"RGBA16F"|"RG16F"|"R16F"} [format="RGBA8"] - Pixel storage format for this pack.
     * @property {GpuTextureSetPackData} data - Packed pixel data for one texture-array layer.
     */

    /**
     * Packed GPU texture-set tile payload.
     *
     * This is not an OpenSeadragon-native data type. It is a FlexRenderer tile
     * payload accepted through the `gpuTextureSet` cache format. Adapters may
     * provide `getType()` for compatibility with FlexDrawer cache detection, but
     * renderer preparation should validate the structural fields rather than
     * require an OpenSeadragon-specific object instance.
     *
     * @typedef {object} GpuTextureSetTileData
     * @property {function(): string} [getType] - Optional compatibility method returning `"gpuTextureSet"`.
     * @property {number} width - Texture width in pixels.
     * @property {number} height - Texture height in pixels.
     * @property {GpuTextureSetPack[]} packs - Packed texture layers.
     * @property {number} [channelCount] - Logical channel count represented by all packs.
     *   Defaults to `packs.length * componentsPerPack` of the declared format, so a
     *   single `R16F` pack defaults to 1 channel rather than 4.
     */

    /**
     * Renderer-neutral GPU texture-set preparation options.
     *
     * `data` is a tile-source-provided packed texture payload. Backends decide
     * which concrete payload shapes they support.
     *
     * @typedef {object} PrepareGpuTextureTileOptions
     * @property {GpuTextureSetTileData} data - GPU texture-set payload to prepare.
     * @property {RasterTileTextureOptions} [textureOptions] - Texture preparation options.
     */

    /**
     * Successful prepared tile result.
     *
     * `resource` is backend-owned. Callers may store it, but must release it
     * through `FlexRenderer#releasePreparedTileResource(...)`.
     *
     * `texture` is a compatibility alias for the current WebGL first-pass path.
     *
     * @typedef {object} PreparedRasterTileSuccess
     * @property {true} ok - Whether preparation succeeded.
     * @property {*} resource - Backend-owned prepared resource.
     * @property {*} texture - Compatibility alias for the current WebGL texture resource.
     * @property {number} width - Prepared source width in pixels.
     * @property {number} height - Prepared source height in pixels.
     * @property {number} textureDepth - Number of backend texture layers.
     * @property {number} packCount - Number of source packs represented by the resource.
     * @property {number} channelCount - Number of source channels represented by the resource.
     * @property {number} [componentsPerPack] - Components carried by one texture layer (1, 2 or 4).
     *   Absent for bitmap tiles, which are always 4.
     */

    /**
     * Prepared tile result.
     *
     * @typedef {PreparedRasterTileSuccess | PreparedTileFailure} PreparedRasterTileResult
     */

    /**
     * @typedef {object} FPRenderVectorTileBatch
     * @property {WebGLBuffer} vboPos
     * @property {WebGLBuffer} vboParam
     * @property {WebGLBuffer} ibo
     * @property {number} count
     * @property {number} [lineWidth]
     */

    /**
     * Renderer-ready first-pass vector tile data.
     *
     * Prepared vector tile batches, including fills, stroke-triangle lines, native line primitives with optional lineWidth, and points.
     *
     * @typedef {object} FPRenderVectorTile
     * @property {FPRenderVectorTileBatch[]} [fills]
     * @property {FPRenderVectorTileBatch[]} [lines]
     * @property {FPRenderVectorTileBatch[]} [linePrimitives]
     * @property {FPRenderVectorTileBatch[]} [points]
     */

    /**
     * One raw vector mesh feature produced by a tile source.
     *
     * This is renderer-neutral source data. Backends prepare it into
     * `FPRenderVectorTileBatch` objects.
     *
     * @typedef {object} VectorMeshFeature
     * @property {Float32Array|number[]} vertices - Packed vertices as vec4(x, y, depth, textureId).
     * @property {Uint32Array|number[]} indices - Indices into the vertex array.
     * @property {number[]} [color] - Constant RGBA color used when parameters are absent.
     * @property {Float32Array|number[]} [parameters] - Per-vertex payload. For icons: vec4(xStart, yStart, width, height).
     * @property {number} [lineWidth=1] - Native line width in pixels. Used only for `linePrimitives`.
     */

    /**
     * Renderer-neutral vector mesh tile payload.
     *
     * This is the raw tile-source payload. It does not contain backend resources.
     *
     * @typedef {object} VectorMeshTileData
     * @property {VectorMeshFeature[]} [fills] - Polygon fill triangle meshes.
     * @property {VectorMeshFeature[]} [lines] - Stroke triangle meshes rendered with triangles.
     * @property {VectorMeshFeature[]} [linePrimitives] - Native line segment meshes rendered with backend line primitives.
     * @property {VectorMeshFeature[]} [points] - Point marker and icon meshes.
     */

    /**
     * Renderer-neutral vector tile preparation options.
     *
     * @typedef {object} PrepareVectorTileOptions
     * @property {VectorMeshTileData} data - Vector mesh payload to prepare.
     */

    /**
     * Successful prepared vector tile result.
     *
     * `resource` is backend-owned and must be released through
     * `FlexRenderer#releasePreparedTileResource(...)`.
     *
     * @typedef {object} PreparedVectorTileSuccess
     * @property {true} ok - Whether preparation succeeded.
     * @property {*} resource - Backend-owned prepared vector resource.
     * @property {FPRenderVectorTile} vectors - Renderer-ready vector batches.
     */

    /**
     * Failed prepared tile result.
     *
     * @typedef {object} PreparedTileFailure
     * @property {false} ok - Whether preparation succeeded.
     * @property {"tainted-data" | "invalid-data" | "unsupported-data" | "webgl-upload-failed"} reason - Stable preparation failure reason.
     * @property {*} [error] - Original backend/browser error, when available.
     */

    /**
     * Prepared vector tile result.
     *
     * @typedef {PreparedVectorTileSuccess | PreparedTileFailure} PreparedVectorTileResult
     */

    /**
     * Renderer-ready first-pass diagnostic tile data.
     *
     * Entries in `FPRenderPackage.diagnostics` represent tiles that could not
     * be rendered as normal raster or vector data. The containing first-pass
     * package supplies the target source and stencil layers.
     *
     * @typedef {object} FPRenderDiagnosticTile
     * @property {string} [reason] - Optional machine-readable diagnostic reason.
     * @property {Float32Array | number[]} transformMatrix - Region transform used by the first pass.
     * @property {Float32Array | number[]} position - Region corner positions, matching raster tile geometry.
     */

    /**
     * @typedef {object} FPRenderPackage
     * @property {FPRenderRasterTile[]} tiles
     * @property {FPRenderVectorTile[]} [vectors]
     * @property {FPRenderDiagnosticTile[]} [diagnostics]
     * @property {number[][]} stencilPolygons
     */

    /**
     * @typedef {object} SPRenderPackage
     * @property {number} zoom
     * @property {number} pixelSize  CSS px per image px of the bound tiled image
     * @property {number[]|number} [devicePixelScale]  framebuffer px per CSS px as [x, y]
     *      (the two differ because the framebuffer size is rounded per axis); a bare
     *      number is taken as isotropic. Defaults to 1.
     * @property {number[]} [imageOriginPx]  bound image (0,0) in framebuffer px, bottom-left origin
     * @property {number} opacity
     * @property {ShaderLayer} shader
     * @property {Uint8Array|undefined} iccLut  TODO also support error rendering by passing some icon texture & rendering where nothing was rendered but should be (-> use mask, but how we force tiles to come to render if they are failed?  )
     */

    /**
     * Prepared two-pass renderer frame.
     *
     * This object is the main public boundary between `FlexDrawer` and
     * `FlexRenderer` for the normal viewer draw path. It contains renderer-ready
     * packages, not raw OpenSeadragon viewer, viewport, tile cache, or TiledImage
     * control objects.
     *
     * `FlexDrawer` builds this object from OpenSeadragon state. `FlexRenderer`
     * executes the render passes.
     *
     * @typedef {object} RenderFrame
     * @property {FPRenderPackage[]} firstPass - First-pass render packages.
     * @property {SPRenderPackage[]} secondPass - Second-pass render packages.
     */

    /**
     * Options for `OpenSeadragon.FlexRenderer#render`.
     *
     * @typedef {object} RenderOptions
     * @property {object} [secondPassOptions] - Backend-specific options forwarded to `renderSecondPass(...)`.
     */

    /**
     * Descriptor returned by renderer pass methods.
     *
     * First-pass outputs may expose backend-owned intermediate textures and stencil
     * textures. A second-pass render to the visible canvas usually does not expose
     * a texture, but still returns a descriptor so callers can distinguish between
     * submitted render work and a valid no-op.
     *
     * @typedef {object} RenderOutput
     * @property {number} textureDepth - Number of color/intermediate texture layers exposed by this output.
     * @property {number} stencilDepth - Number of stencil/source-mask texture layers exposed by this output.
     * @property {WebGLTexture|undefined} [texture] - Backend-owned color/intermediate TEXTURE_2D_ARRAY texture, when exposed.
     * @property {WebGLTexture|undefined} [stencil] - Backend-owned stencil/source-mask TEXTURE_2D_ARRAY texture, when exposed.
     * @property {boolean} [rendered=true] - Whether this pass submitted render work.
     * @property {string} [pass] - Pass that produced this descriptor, for example `'first-pass'` or `'second-pass'`.
     * @property {string} [reason] - Diagnostic reason when `rendered` is false or when fallback output normalization was needed.
     */

    /**
     * @typedef {object} FlexRendererOptions
     *
     * @property {string} uniqueId
     *
     * @property {string} webGLPreferredVersion    prefered WebGL version, "1.0" or "2.0"
     *
     * @property {string} [sharedContextKey] optional page-global key used to share one WebGL context across renderer instances
     *
     * @property {"auto"|"blit"|"read-pixels"} [presentationTransfer="auto"] shared-context only (ignored for
     *      private renderers): how each frame moves from the shared WebGL canvas onto this renderer's 2D
     *      presentation canvas. "blit" keeps it on the GPU (blitFramebuffer into the shared default
     *      framebuffer + drawImage); "read-pixels" is the old synchronous CPU readback. "auto" probes the
     *      blit route once per shared context and falls back to read-pixels for good if the probe fails.
     *      "blit" skips the probe but still falls back when the route's preconditions do not hold.
     *      The route that ran is readable from `renderer.presentationTransferMode`.
     *
     * @property {"warn-skip"|"throw"} [sharedContextBusyPolicy="warn-skip"] internal policy used when a shared context is already rendering
     *
     * @property {boolean} debug                   debug mode on/off
     *
     * @property {"auto"|"unorm8"|"float16"} [precision="unorm8"] precision of the first-pass color target.
     *      Note this is the *intermediate* the tiles are composited into, not the tile upload format:
     *      a float tile is always uploaded as RGBA16F, but an RGBA8 target quantizes and clamps it
     *      to [0,1] before any ShaderLayer samples it.
     *
     *      `unorm8` (default) allocates the offscreen color array as RGBA8 and never upgrades.
     *      `float16` allocates it as RGBA16F unconditionally, so float tile data reaches ShaderLayers
     *      unquantized and unclamped, including negative values.
     *      `auto` negotiates: the *data* declares whether it carries float precision (the drawer calls
     *      {@link FlexRenderer#setDataCarriesHighPrecision}), and a ShaderLayer may veto by returning
     *      false from its static `supportsHighPrecision()` or by carrying `precision: "unorm8"` in its
     *      config. A layer may also demand float over 8-bit data with config `precision: "float16"`.
     *
     *      `float16` requires `EXT_color_buffer_half_float` or `EXT_color_buffer_float`; without them the
     *      renderer warns and falls back to `unorm8`. Memory cost: the color array doubles in size —
     *      which is why the default is off and enabling `auto` is a deployment decision.
     *
     * @property {boolean} [renderDiagnostics=true] if true, first-pass diagnostic regions are rendered when provided
     * @property {string} [minificationFilter="default"] `default` or `max`; see {@link FlexRenderer#setMinificationFilter}
     *
     * @property {string} [backgroundColor="#00000000"] #RGB or #RGBA hex, default undefined - transparent
     * @property {number[]} [presentationClearColor=[1,1,1,1]] RGBA in [0,1] the presentation
     *      canvas is cleared to each frame — the backdrop a translucent layer blends toward.
     *      Readable back via `renderer.presentationClearColor`, which is what an offscreen
     *      render must composite onto to reproduce the on-screen picture.
     *      A translucent backdrop must be supplied with RGB already premultiplied by alpha:
     *      the context is created with `premultipliedAlpha: true`, so `[1, 1, 1, 0.5]` writes
     *      a pixel the compositor treats as out of range, and a 2D composite of the same
     *      nominal colour would not match it.
     *
     * @property {boolean} interactive             if true (default), the layers are configured for interactive changes (not applied by default)
     *
     * @property {HTMLControlsHandler} htmlHandler function that ensures individual ShaderLayer's controls' HTML is properly present at DOM
     * @property {function} htmlReset              callback called when a program is reset - html needs to be cleaned
     *
     * @property {Function} redrawCallback          function called when user input changed; triggers re-render of the viewport
     * @property {Function} refetchCallback        function called when underlying data changed; triggers re-initialization of the whole WebGLDrawer
     *
     * @property {object} canvasOptions extra WebGL context attributes. `alpha`, `premultipliedAlpha`
     *      and `preserveDrawingBuffer` are always forced to `true` (the pipeline outputs premultiplied
     *      colour); passing other values for them has no effect. Shared contexts also force
     *      `antialias: false`: nothing draws geometry into the shared default framebuffer, and a
     *      multisampled one cannot receive the presentation blit.
     * @property {boolean} canvasOptions.stencil
     */

    /**
     * WebGL Renderer for OpenSeadragon.
     *
     * Manages ShaderLayers, their controls, and a WebGL context to allow rendering using WebGL.
     *
     * Renders in two passes:
     *  1st pass joins tiles and creates masks where we should draw
     *  2nd pass draws the actual data using shaders
     *
     * @property {RegExp} idPattern
     * @property {string[]} SUPPORTED_BLEND_MODES
     *
     * @memberof OpenSeadragon
     */
    class FlexRenderer extends $.EventSource {
        /**
         * @param {FlexRendererOptions} options
         */
        constructor(options) {
            super();

            if (!this.constructor.idPattern.test(options.uniqueId)) {
                throw new Error("$.FlexRenderer::constructor: invalid ID! Id can contain only letters, numbers and underscore. ID: " + options.uniqueId);
            }

            /**
             * FlexRenderer instance ID.
             * @type {string}
             */
            this.id = options.uniqueId;

            this._rendererInstanceId = ++this.constructor._rendererInstanceIdSeed;
            this._destroyed = false;

            this.webGLPreferredVersion = options.webGLPreferredVersion;

            this.debug = options.debug;

            // Precision of the first-pass color target. The master switch: "unorm8" (default)
            // never upgrades, "auto" negotiates from the data (see setDataCarriesHighPrecision),
            // "float16" forces. Default off because a float target doubles the offscreen color
            // array, per renderer -- and every viewer also has a navigator renderer.
            this._requestedColorPrecision = this.constructor.normalizeColorPrecision(options.precision);
            this._colorTargetPrecision = "unorm8";
            this._applyingColorPrecision = false;
            this._highPrecisionUnavailableWarned = false;

            // Set by the drawer once it knows what the tiles carry. The renderer never sniffs
            // tiles itself: only the drawer sees the whole world and can aggregate over it.
            this._dataCarriesHighPrecision = false;
            this._precisionDiagnosticsEmitted = new Set();

            this._sharedContextBusyPolicy = options.sharedContextBusyPolicy === "throw" ? "throw" : "warn-skip";
            this._warningsEmitted = new Set();
            this._warningCounts = {};

            this._renderDiagnostics = options.renderDiagnostics !== false;

            this._minificationFilter = options.minificationFilter === "max" ? "max" : "default";

            this._background = options.backgroundColor || "#00000000";

            // The colour the presentation canvas is cleared to before every frame:
            // what the user sees where no layer covers the viewport, and therefore
            // what a translucent layer blends toward. Opaque white is what every
            // consumer has seen so far, so it stays the default. It is an option --
            // and readable back -- because a consumer rendering the same scene
            // offscreen has to reproduce this backdrop to get the same picture, and
            // hardcoding it in three places made that impossible to do correctly.
            this._presentationClearColor = Array.isArray(options.presentationClearColor)
                && options.presentationClearColor.length === 4
                && options.presentationClearColor.every(v => typeof v === "number" && isFinite(v))
                ? options.presentationClearColor.slice()
                : [1, 1, 1, 1];

            this.redrawCallback = options.redrawCallback;
            this.refetchCallback = options.refetchCallback;
            this.interactive = options.interactive === undefined ? !!options.htmlHandler : !!options.interactive;
            this.htmlHandler = this.interactive ? options.htmlHandler : null;

            if (this.htmlHandler) {
                if (!options.htmlReset) {
                    throw Error("$.FlexRenderer::constructor: htmlReset callback is required when htmlHandler is set!");
                }
                this.htmlReset = options.htmlReset;
            } else {
                this.htmlReset = () => {};
            }

            this.running = false;
            this._program = null;            // WebGLProgram
            // Fallback slot for _bindGLProgram() when this renderer owns its context alone. In
            // shared-context mode the slot lives on the shared entry instead, because
            // CURRENT_PROGRAM is a property of the context, not of the renderer.
            this.__currentGLProgram = null;
            this._shaders = {};
            this._shadersOrder = null;
            this._programImplementations = {};
            this.__firstPassResult = null;
            this.__finalPassResult = null;
            this._finalColorTarget = null;

            this._renderX = 0;
            this._renderY = 0;
            this._renderWidth = 0;
            this._renderHeight = 0;
            this._renderLevels = 0;
            this._renderTiledImageCount = 0;

            this._inspectorState = this.constructor.normalizeInspectorState();
            this._interactionState = new InteractionState();

            this._sharedContextKey = this.constructor.normalizeSharedContextKey(options.sharedContextKey);
            this.canvasContextOptions = this.constructor.normalizeCanvasOptions(options.canvasOptions, {
                shared: !!this._sharedContextKey
            });
            this._presentationTransfer = this.constructor.normalizePresentationTransfer(options.presentationTransfer);
            this._presentationTransferMode = null;
            this._sharedContextEntry = null;
            this._contextLost = false;

            let canvas = null;
            let webGLRenderingContext = null;
            const WebGLImplementationClass = this.constructor.determineBackend(this.webGLPreferredVersion);

            if (this._sharedContextKey) {
                let entry = this.constructor._sharedContexts.get(this._sharedContextKey);

                if (entry) {
                    if (entry.webGLPreferredVersion !== this.webGLPreferredVersion) {
                        throw new Error(
                            `$.FlexRenderer::constructor: shared context '${this._sharedContextKey}' already exists with ` +
                            `WebGL version '${entry.webGLPreferredVersion}', but renderer '${this.id}' requested ` +
                            `'${this.webGLPreferredVersion}'. Use the same webGLPreferredVersion or a different sharedContextKey.`
                        );
                    }

                    const existingOptions = entry.canvasOptions || {};
                    const requestedOptions = this.canvasContextOptions || {};
                    const optionKeys = new Set(Object.keys(existingOptions).concat(Object.keys(requestedOptions)));
                    let optionsMatch = true;

                    for (const optionKey of optionKeys) {
                        if (existingOptions[optionKey] !== requestedOptions[optionKey]) {
                            optionsMatch = false;
                            break;
                        }
                    }

                    if (!optionsMatch) {
                        entry.ignoredReconfigurationCount++;
                        this._warningCounts["shared-context-options-ignored"] =
                            (this._warningCounts["shared-context-options-ignored"] || 0) + 1;

                        if (!this._warningsEmitted.has("shared-context-options-ignored")) {
                            this._warningsEmitted.add("shared-context-options-ignored");
                            $.console.warn(
                                `FlexRenderer shared context '${this._sharedContextKey}' already exists. ` +
                                `Ignoring canvasOptions requested by renderer '${this.id}'. First owner wins.`,
                                {
                                    existing: existingOptions,
                                    requested: requestedOptions
                                }
                            );
                        }
                    }
                } else {
                    canvas = document.createElement("canvas");
                    webGLRenderingContext = $.FlexRenderer.WebGLImplementation.createWebglContext(
                        canvas,
                        this.webGLPreferredVersion,
                        this.canvasContextOptions
                    );

                    if (webGLRenderingContext) {
                        entry = {
                            key: this._sharedContextKey,
                            canvas: canvas,
                            gl: webGLRenderingContext,
                            webGLPreferredVersion: this.webGLPreferredVersion,
                            canvasOptions: $.extend(true, {}, this.canvasContextOptions),
                            refCount: 0,
                            renderers: new Set(),
                            // The context-global CURRENT_PROGRAM, tracked here so every renderer
                            // sharing this context agrees on what is bound.
                            __currentGLProgram: null,
                            lost: false,
                            restored: false,
                            busy: false,
                            activeRenderer: null,
                            ignoredReconfigurationCount: 0,
                            busySkipCount: 0,
                            contextLostSkipCount: 0,
                            // Per-context outcome of the presentation blit probe; see _presentFinalColorTarget().
                            presentationTransferState: null
                        };

                        entry.handleContextLost = (event) => {
                            if (event && typeof event.preventDefault === "function") {
                                event.preventDefault();
                            }

                            entry.lost = true;
                            entry.restored = false;
                            entry.__currentGLProgram = null;
                            entry.presentationTransferState = null;

                            for (const renderer of entry.renderers) {
                                renderer._contextLost = true;
                                renderer.__firstPassResult = null;
                                renderer.__finalPassResult = null;

                                renderer._warningCounts["shared-context-lost"] =
                                    (renderer._warningCounts["shared-context-lost"] || 0) + 1;

                                if (!renderer._warningsEmitted.has("shared-context-lost")) {
                                    renderer._warningsEmitted.add("shared-context-lost");
                                    $.console.warn(
                                        `FlexRenderer shared context '${entry.key}' was lost. ` +
                                        `Automatic restoration is not supported yet.`
                                    );
                                }
                            }
                        };

                        entry.handleContextRestored = () => {
                            entry.restored = true;
                            entry.presentationTransferState = null;

                            for (const renderer of entry.renderers) {
                                renderer._warningCounts["shared-context-restored"] =
                                    (renderer._warningCounts["shared-context-restored"] || 0) + 1;

                                if (!renderer._warningsEmitted.has("shared-context-restored")) {
                                    renderer._warningsEmitted.add("shared-context-restored");
                                    $.console.warn(
                                        `FlexRenderer shared context '${entry.key}' was restored by the browser, ` +
                                        `but automatic GPU resource rebuild is not supported yet. Recreate the renderer/viewer.`
                                    );
                                }
                            }
                        };

                        canvas.addEventListener("webglcontextlost", entry.handleContextLost, false);
                        canvas.addEventListener("webglcontextrestored", entry.handleContextRestored, false);

                        this.constructor._sharedContexts.set(this._sharedContextKey, entry);
                    }
                }

                if (entry) {
                    entry.refCount++;
                    entry.renderers.add(this);

                    this._sharedContextEntry = entry;
                    this.canvasContextOptions = entry.canvasOptions;

                    canvas = entry.canvas;
                    webGLRenderingContext = entry.gl;
                }
            } else {
                canvas = document.createElement("canvas");
                webGLRenderingContext = $.FlexRenderer.WebGLImplementation.createWebglContext(
                    canvas,
                    this.webGLPreferredVersion,
                    this.canvasContextOptions
                );
            }

            if (!webGLRenderingContext) {
                throw new Error("$.FlexRenderer::constructor: Could not create WebGLRenderingContext!");
            }

            const presentationCanvas = this._sharedContextEntry ? document.createElement("canvas") : canvas;

            /**
             * @type {WebGLRenderingContext | WebGL2RenderingContext}
             */
            this.gl = webGLRenderingContext;

            /**
             * @type {WebGLImplementation}
             */
            this.backend = new WebGLImplementationClass(this, webGLRenderingContext);

            this.webGLCanvas = canvas;
            this.presentationCanvas = presentationCanvas;
            this._renderWidth = presentationCanvas.width;
            this._renderHeight = presentationCanvas.height;

            this.canvas = this.presentationCanvas;

            // Resolve before init() so the first-pass program is compiled with the right
            // precision qualifiers on the very first build. No programs exist yet, so nothing
            // is rebuilt and no textures are allocated here.
            this._applyColorTargetPrecision({ reallocate: false });

            // Should be last call of the constructor to make sure everything is initialized
            this.backend.init();

            /**
             * Original construction options.
             *
             * @type {object}
             */
            this.options = options || {};
        }

        /**
         * Search through all FlexRenderer properties to find one that extends WebGLImplementation and its getVersion() method returns <version> input parameter.
         *
         * @param {String} version WebGL version, "1.0" or "2.0"
         * @returns {typeof WebGLImplementation}
         */
        static determineBackend(version) {
            const namespace = $.FlexRenderer;

            for (let property in namespace) {
                const backend = namespace[ property ];
                const proto = backend && backend.prototype;

                if (proto && proto instanceof namespace.WebGLImplementation &&
                    $.isFunction( proto.getVersion ) && proto.getVersion.call( backend ) === version) {
                        return backend;
                }
            }

            throw new Error("$.FlexRenderer::determineBackend: Could not find WebGLImplementation with version " + version);
        }

        /**
         * Normalize a shared WebGL context key.
         *
         * Empty, null, undefined, and false values disable shared-context mode.
         *
         * @param {*} value
         * @return {string|null}
         */
        static normalizeSharedContextKey(value) {
            if (value === undefined || value === null || value === false) {
                return null;
            }

            const key = String(value).trim();
            return key || null;
        }

        /**
         * Normalize the requested first-pass color target precision.
         *
         * Unknown values fall back to the default rather than throwing: precision is a rendering
         * quality knob, and a typo must not take the viewer down.
         *
         * @param {*} value
         * @return {"auto"|"unorm8"|"float16"}
         */
        static normalizeColorPrecision(value) {
            if (value === "unorm8" || value === "float16" || value === "auto") {
                return value;
            }

            if (value !== undefined && value !== null && value !== "") {
                $.console.warn(`FlexRenderer: unknown precision '${value}', using "unorm8".`);
            }

            return "unorm8";
        }

        /**
         * @param {*} value
         * @return {"auto"|"blit"|"read-pixels"}
         */
        static normalizePresentationTransfer(value) {
            if (value === "auto" || value === "blit" || value === "read-pixels") {
                return value;
            }

            if (value !== undefined && value !== null && value !== "") {
                $.console.warn(`FlexRenderer: unknown presentationTransfer '${value}', using "auto".`);
            }

            return "auto";
        }

        /**
         * Normalize WebGL context creation options.
         *
         * Forces alpha, premultipliedAlpha and preserveDrawingBuffer to true, mirroring
         * WebGLImplementation.createWebglContext(...): rendering writes premultiplied colour
         * and the presentation canvas is composited as such. For a shared context also forces
         * antialias to false: the shared default framebuffer only ever receives the presentation
         * blit, which is illegal into a multisampled framebuffer. Forced before shared-context
         * comparison so renderers sharing a context compare consistently.
         *
         * @param {object|undefined} options
         * @param {object} [context]
         * @param {boolean} [context.shared=false] whether the options are for a shared context
         * @return {object}
         */
        static normalizeCanvasOptions(options = undefined, { shared = false } = {}) {
            const normalized = $.extend(true, {}, options || {});

            if (shared) {
                if (normalized.antialias === true) {
                    $.console.warn("FlexRenderer: canvasOptions.antialias is forced to false in shared-context mode.");
                }
                normalized.antialias = false;
            }

            for (const key of ["alpha", "premultipliedAlpha", "preserveDrawingBuffer"]) {
                if (normalized[key] === false) {
                    $.console.warn(`FlexRenderer: canvasOptions.${key}=false is not supported and is overridden to true.`);
                }
            }

            normalized.alpha = true;
            normalized.premultipliedAlpha = true;
            normalized.preserveDrawingBuffer = true;

            return normalized;
        }

        /**
         * Return JSON-safe diagnostic information for page-global shared WebGL contexts.
         *
         * This does not expose WebGL contexts, canvases, textures, framebuffers, backend
         * instances, or mutable registry entries.
         *
         * @return {object[]}
         */
        static getSharedContextStatus() {
            return Array.from(this._sharedContexts.values()).map(entry => ({
                key: entry.key,
                webGLPreferredVersion: entry.webGLPreferredVersion,
                canvasOptions: $.extend(true, {}, entry.canvasOptions),
                refCount: entry.refCount,
                lost: !!entry.lost,
                restored: !!entry.restored,
                busy: !!entry.busy,
                activeRendererInstanceId: entry.activeRenderer ? entry.activeRenderer._rendererInstanceId : null,
                width: entry.canvas ? entry.canvas.width : 0,
                height: entry.canvas ? entry.canvas.height : 0,
                ignoredReconfigurationCount: entry.ignoredReconfigurationCount || 0,
                busySkipCount: entry.busySkipCount || 0,
                contextLostSkipCount: entry.contextLostSkipCount || 0,
                presentationTransfer: entry.presentationTransferState ? {
                    probed: !!entry.presentationTransferState.probed,
                    blitAvailable: entry.presentationTransferState.blitAvailable,
                    samples: entry.presentationTransferState.samples,
                    reason: entry.presentationTransferState.reason
                } : null,
                renderers: Array.from(entry.renderers || []).map(renderer => {
                    const viewer = renderer.viewer;
                    const viewerId = viewer && viewer.element && viewer.element.id ? viewer.element.id : null;

                    return {
                        instanceId: renderer._rendererInstanceId,
                        uniqueId: renderer.id || null,
                        viewerId: viewerId,
                    };
                })
            }));
        }

        /**
         * Pre-compilation shader configuration cleanup
         * @param {ShaderLayerConfig} config
         * @param {NormalizationContext} context
         * @return {ShaderLayerConfig}
         */
        /**
         * Whether a shader layer config takes part in rendering. The single rule both shader
         * assembly sides (compute definitions and stack execution) use, so they cannot disagree.
         *
         * `visible` is documented as number|boolean, but values reach it from URLs, form fields and
         * persisted sessions; the string "0" is truthy in JS and used to render a hidden layer.
         * @param {ShaderLayerConfig|null|undefined} config
         * @returns {boolean}
         */
        static isShaderConfigActive(config) {
            if (!config || config.type === "none" || config.error) {
                return false;
            }
            return !FlexRenderer._isFalsyVisibility(config.visible);
        }

        static _isFalsyVisibility(visible) {
            if (visible === undefined) {
                return false;
            }
            if (typeof visible === "string") {
                const value = visible.trim().toLowerCase();
                return value === "" || value === "0" || value === "false";
            }
            return !visible;
        }

        /**
         * Find the first unbalanced brace or parenthesis in GLSL source, ignoring comments.
         * Used to reject a malformed layer or global include before it reaches the compiler, where
         * one stray brace fails the whole program (e.g. "'{' : syntax error" when a function
         * definition ends up nested inside another).
         * @param {string} source
         * @returns {{line: number, char: string, reason: string}|null} null when balanced
         */
        static findGlslImbalance(source) {
            if (typeof source !== "string") {
                return null;
            }
            const stack = [];
            const pairs = { "}": "{", ")": "(" };
            let line = 1;
            for (let i = 0; i < source.length; i++) {
                const c = source[i];
                if (c === "\n") {
                    line++;
                } else if (c === "/" && source[i + 1] === "/") {
                    while (i < source.length && source[i] !== "\n") {
                        i++;
                    }
                    line++;
                } else if (c === "/" && source[i + 1] === "*") {
                    i += 2;
                    while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
                        if (source[i] === "\n") {
                            line++;
                        }
                        i++;
                    }
                    i++;
                } else if (c === "{" || c === "(") {
                    stack.push({ c, line });
                } else if (c === "}" || c === ")") {
                    const open = stack.pop();
                    if (!open || open.c !== pairs[c]) {
                        return { line, char: c, reason: open ?
                            `'${c}' closes '${open.c}' opened on line ${open.line}` : `unmatched '${c}'` };
                    }
                }
            }
            if (stack.length) {
                const open = stack[stack.length - 1];
                return { line: open.line, char: open.c, reason: `'${open.c}' is never closed` };
            }
            return null;
        }

        static normalizeShaderConfig(config, context = {}) {
            if (!config || typeof config !== "object") {
                return config;
            }

            // Coerce string visibility in place: the config object is shared between the main
            // and navigator drawers, and both must see the same value.
            if (typeof config.visible === "string") {
                const coerced = FlexRenderer._isFalsyVisibility(config.visible) ? 0 : 1;
                if (!FlexRenderer.__warnedStringVisible) {
                    FlexRenderer.__warnedStringVisible = true;
                    $.console.warn(`[flex-renderer] shader config 'visible' must be a number or boolean, ` +
                        `got the string '${config.visible}' (id '${config.id || context.shaderId}'); ` +
                        `treated as ${coerced}.`);
                }
                config.visible = coerced;
            }

            let normalized = config;
            const Shader = normalized.type ? $.FlexRenderer.ShaderLayerRegistry.get(normalized.type) : null;

            if (Shader && typeof Shader.normalizeConfig === "function") {
                const next = Shader.normalizeConfig(normalized, context);
                if (next && typeof next === "object") {
                    normalized = next;
                }
            }

            if (normalized.shaders && typeof normalized.shaders === "object" && !Array.isArray(normalized.shaders)) {
                normalized.shaders = $.FlexRenderer.normalizeShaderMap(normalized.shaders, {
                    ...context,
                    parentConfig: normalized
                });
            }

            return normalized;
        }

        /**
         * Normalize shader configuration map - all shaders at once.
         * @param {Record<string, ShaderLayerConfig>} shaderMap
         * @param {NormalizationContext} context
         * @return {Record<string, ShaderLayerConfig>}
         */
        static normalizeShaderMap(shaderMap, context = {}) {
            if (!shaderMap || typeof shaderMap !== "object" || Array.isArray(shaderMap)) {
                return shaderMap;
            }

            for (const shaderId of Object.keys(shaderMap)) {
                shaderMap[shaderId] = $.FlexRenderer.normalizeShaderConfig(shaderMap[shaderId], {
                    ...context,
                    shaderId,
                    path: Array.isArray(context.path) ? context.path.concat([shaderId]) : [shaderId]
                });
            }

            return shaderMap;
        }

        /**
         * Get Currently used WebGL version
         * @return {String|*}
         */
        get webglVersion() {
            return this.backend.webGLVersion;
        }

        /**
         * Return the backing canvas that owns the active WebGL context.
         *
         * @return {HTMLCanvasElement}
         */
        getWebGLCanvas() {
            return this.webGLCanvas;
        }

        /**
         * Return the renderer-local canvas that represents the latest presentable output.
         *
         * In private-context mode this is the same canvas as the WebGL backing canvas.
         *
         * @return {HTMLCanvasElement}
         */
        getPresentationCanvas() {
            return this.presentationCanvas;
        }

        /**
         * Convert a client-space point ({clientX, clientY}) into renderer
         * framebuffer pixels. Returned coordinates are physical pixels with
         * bottom-left origin, directly comparable to `gl_FragCoord.xy`, and
         * are devicePixelRatio-aware.
         *
         * Forwards to the attached drawer when available (the drawer owns the
         * on-page event target). Falls back to using the presentation canvas
         * as both the framebuffer source and the bounding-rect source, which
         * is correct when the presentation canvas is the DOM-attached canvas.
         *
         * @param {{clientX: number, clientY: number}} point
         * @return {{x: number, y: number}}
         */
        clientPointToFramebufferPx(point) {
            if (this.drawer && typeof this.drawer.clientPointToFramebufferPx === "function") {
                return this.drawer.clientPointToFramebufferPx(point);
            }
            const canvas = this.presentationCanvas;
            if (!canvas || typeof canvas.getBoundingClientRect !== "function") {
                return { x: 0, y: 0 };
            }
            const rect = canvas.getBoundingClientRect();
            const scaleX = rect.width ? canvas.width / rect.width : 1;
            const scaleY = rect.height ? canvas.height / rect.height : 1;
            return {
                x: (point.clientX - rect.left) * scaleX,
                y: (rect.bottom - point.clientY) * scaleY,
            };
        }

        /**
         * Return whether this renderer is attached to a page-global shared WebGL context.
         *
         * @return {boolean}
         */
        isSharedContext() {
            return !!this._sharedContextEntry;
        }

        /**
         * Return the shared WebGL context key used by this renderer.
         *
         * Returns null for private-context renderers.
         *
         * @returns {?string} Shared context key, or null.
         */
        getSharedContextKey() {
            if (!this._sharedContextEntry) {
                return null;
            }

            return this.options && this.options.sharedContextKey ?
                this.options.sharedContextKey :
                null;
        }

        /**
         * Return the configured shared-context busy policy.
         *
         * @returns {*|undefined} Busy policy value, if configured.
         */
        getSharedContextBusyPolicy() {
            return this.options ? this.options.sharedContextBusyPolicy : undefined;
        }

        /**
         * Return the last configured render dimensions in physical framebuffer pixels.
         *
         * @return {{x: number, y: number, width: number, height: number, levels: number, tiledImageCount: number}}
         */
        getRenderDimensions() {
            return {
                x: this._renderX || 0,
                y: this._renderY || 0,
                width: this._renderWidth || 0,
                height: this._renderHeight || 0,
                levels: this._renderLevels || 0,
                tiledImageCount: this._renderTiledImageCount || 0,
            };
        }

        /**
         * Set viewport dimensions.
         * @param {Number} x
         * @param {Number} y
         * @param {Number} width
         * @param {Number} height
         * @param {Number} levels number of layers that are rendered, kind of 'depth' parameter, an integer
         *
         * @instance
         * @memberof FlexRenderer
         */
        setDimensions(x, y, width, height, levels, tiledImageCount) {
            this._renderX = x || 0;
            this._renderY = y || 0;
            this._renderWidth = width || 0;
            this._renderHeight = height || 0;
            this._renderLevels = levels || 0;
            this._renderTiledImageCount = tiledImageCount || 0;

            const webGLCanvas = this.getWebGLCanvas();
            const presentationCanvas = this.getPresentationCanvas();

            if (this._sharedContextEntry) {
                const requiredWidth = Math.max(0, Math.ceil(Number(width) || 0));
                const requiredHeight = Math.max(0, Math.ceil(Number(height) || 0));

                if (webGLCanvas.width < requiredWidth) {
                    webGLCanvas.width = requiredWidth;
                }

                if (webGLCanvas.height < requiredHeight) {
                    webGLCanvas.height = requiredHeight;
                }
            } else {
                webGLCanvas.width = width;
                webGLCanvas.height = height;
            }

            if (presentationCanvas !== webGLCanvas) {
                presentationCanvas.width = width;
                presentationCanvas.height = height;
            }

            this.gl.viewport(x, y, width, height);

            // Recompile the passes if the resolved precision changed. Runs before the backend
            // allocates, so the offscreen color array below is created with the new format.
            this._applyColorTargetPrecision({ reallocate: false });

            this.backend.setDimensions(x, y, width, height, levels, tiledImageCount);
        }

        /**
         * Precision currently used for the first-pass color target.
         *
         * This is the resolved value, not the requested one: it is `"unorm8"` whenever
         * high-precision targets were asked for but are unsupported by the context.
         *
         * @return {"unorm8"|"float16"}
         *
         * @instance
         * @memberof FlexRenderer
         */
        getColorTargetPrecision() {
            return this._colorTargetPrecision;
        }

        /**
         * Precision requested through configuration ("unorm8" by default).
         *
         * @return {"auto"|"unorm8"|"float16"}
         *
         * @instance
         * @memberof FlexRenderer
         */
        getColorPrecisionOption() {
            return this._requestedColorPrecision;
        }

        /**
         * Declare whether the tile data currently supplied to this renderer carries float
         * precision (values outside [0,1], negatives, quantitative units).
         *
         * This is the data half of the `precision: "auto"` negotiation, and it is the drawer's
         * to report: only the drawer sees the whole world and can aggregate over its tiled
         * images. Deliberately a single boolean rather than a per-image map — the color target
         * is one shared resource, and a per-index map keyed by world position would go stale
         * the moment an image is removed.
         *
         * Re-resolves the target and, if the resolution changed, rebuilds both passes and
         * reallocates the offscreen color array. A no-op under `precision: "unorm8"` or
         * `"float16"`, where configuration already decided.
         *
         * @param {boolean} hasFloatData
         * @return {"unorm8"|"float16"} resolved precision after the change
         *
         * @instance
         * @memberof FlexRenderer
         */
        setDataCarriesHighPrecision(hasFloatData) {
            const next = !!hasFloatData;

            if (next !== this._dataCarriesHighPrecision) {
                this._dataCarriesHighPrecision = next;
                this._applyColorTargetPrecision();
            }

            return this._colorTargetPrecision;
        }

        /**
         * Whether the tile data reported by the drawer carries float precision.
         *
         * @return {boolean}
         *
         * @instance
         * @memberof FlexRenderer
         */
        getDataCarriesHighPrecision() {
            return this._dataCarriesHighPrecision;
        }

        /**
         * Change the requested first-pass color target precision.
         *
         * Rebuilds both passes and reallocates the offscreen color array if the resolved
         * precision actually changes.
         *
         * @param {"auto"|"unorm8"|"float16"} value
         * @return {"unorm8"|"float16"} resolved precision after the change
         *
         * @instance
         * @memberof FlexRenderer
         */
        setColorPrecisionOption(value) {
            const normalized = this.constructor.normalizeColorPrecision(value);

            if (normalized !== this._requestedColorPrecision) {
                this._requestedColorPrecision = normalized;
                this._applyColorTargetPrecision();
            }

            return this._colorTargetPrecision;
        }

        /**
         * Whether any shader in the tree demands a high-precision color target regardless of
         * what the data carries — config `precision: "float16"`.
         *
         * Rare, and intentionally kept separate from the data signal: a layer that produces
         * out-of-range intermediates from ordinary 8-bit input still needs somewhere to put them.
         *
         * @param {Object.<string, ShaderLayer>} shaders
         * @return {boolean}
         * @private
         */
        _shaderTreeDemandsHighPrecision(shaders) {
            for (const id in shaders) {
                const shader = shaders[id];
                if (!shader) {
                    continue;
                }

                const config = typeof shader.getConfig === "function" ? shader.getConfig() : null;
                if (config && config.precision === "float16") {
                    return true;
                }

                if (shader.shaderLayers && this._shaderTreeDemandsHighPrecision(shader.shaderLayers)) {
                    return true;
                }
            }

            return false;
        }

        /**
         * The first shader in the tree that cannot cope with unclamped float values, or null.
         *
         * A veto is renderer-global because the color target is: there is exactly one, so a
         * mixed verdict has no correct answer and the safe resolution is the clamped one.
         *
         * @param {Object.<string, ShaderLayer>} shaders
         * @return {{id: string, type: string}|null} the offending layer, so the diagnostic can name it
         * @private
         */
        _shaderTreeVetoesHighPrecision(shaders) {
            for (const id in shaders) {
                const shader = shaders[id];
                if (!shader) {
                    continue;
                }

                const ShaderClass = shader.constructor;
                const describe = () => ({
                    id: shader.id || id,
                    type: (ShaderClass && typeof ShaderClass.type === "function" && ShaderClass.type()) || "unknown"
                });

                const config = typeof shader.getConfig === "function" ? shader.getConfig() : null;
                if (config && config.precision === "unorm8") {
                    return describe();
                }

                // Absent method = no veto: a layer written before this contract existed made no
                // claim either way, and the data-driven default is the useful one.
                if (ShaderClass && typeof ShaderClass.supportsHighPrecision === "function" &&
                    ShaderClass.supportsHighPrecision() === false) {
                    return describe();
                }

                if (shader.shaderLayers) {
                    const nested = this._shaderTreeVetoesHighPrecision(shader.shaderLayers);
                    if (nested) {
                        return nested;
                    }
                }
            }

            return null;
        }

        /**
         * Resolve the precision the first-pass color target should use right now.
         *
         * `unorm8` / `float16` are configuration deciding outright. `auto` negotiates: the data
         * declares what it carries (or a layer demands float outright), and any layer may veto.
         *
         * @return {"unorm8"|"float16"}
         * @private
         */
        _resolveColorTargetPrecision() {
            if (this._requestedColorPrecision === "unorm8") {
                if (this._dataCarriesHighPrecision) {
                    this._notePrecisionDiagnostic("master-off",
                        "FlexRenderer: tile data carries float precision, but the first-pass color " +
                        "target is RGBA8 because precision is 'unorm8'. Values are quantized to 8 bits " +
                        "and clamped to [0,1] before any ShaderLayer sees them. Set precision: 'auto' " +
                        "to let the data decide (the offscreen color array doubles in size).", "info");
                }
                return "unorm8";
            }

            if (this._requestedColorPrecision !== "float16") {
                const wanted = this._dataCarriesHighPrecision ||
                    this._shaderTreeDemandsHighPrecision(this._shaders);

                if (!wanted) {
                    return "unorm8";
                }

                const veto = this._shaderTreeVetoesHighPrecision(this._shaders);
                if (veto) {
                    this._notePrecisionDiagnostic(`veto:${veto.type}`,
                        `FlexRenderer: high-precision color target refused by shader layer '${veto.id}' ` +
                        `(type '${veto.type}'), which declares it cannot render unclamped float values. ` +
                        "Float tile data is quantized to 8 bits and clamped to [0,1] for the whole renderer.",
                        "warn");
                    return "unorm8";
                }
            }

            if (!this.backend) {
                // Asked before the backend exists — the data signal can arrive that early.
                // Silent: setDimensions re-resolves once the context is up, and warning about
                // an extension we have not looked for yet would be a lie.
                return "unorm8";
            }

            if (this.backend.supportsHighPrecisionTargets) {
                return "float16";
            }

            this._warnHighPrecisionUnavailable();
            return "unorm8";
        }

        /**
         * Emit a precision diagnostic at most once per distinct cause.
         *
         * Resolution runs on every rebuild and every dimension change, so an unguarded log
         * would repeat per frame-ish; but the causes are genuinely different fixes, so they
         * are keyed separately rather than sharing one latch.
         *
         * @param {string} key
         * @param {string} message
         * @param {"info"|"warn"} [level="warn"]
         * @private
         */
        _notePrecisionDiagnostic(key, message, level = "warn") {
            if (this._precisionDiagnosticsEmitted.has(key)) {
                return;
            }
            this._precisionDiagnosticsEmitted.add(key);

            if (level === "info") {
                $.console.info(message);
            } else {
                $.console.warn(message);
            }
        }

        /**
         * Warn once, loudly, that the requested high-precision target is unavailable.
         *
         * A silent downgrade produces plausible-but-wrong pixels, which is the worst possible
         * failure mode for a quantitative viewer — so this is deliberately not a debug-only log.
         *
         * @private
         */
        _warnHighPrecisionUnavailable() {
            if (this._highPrecisionUnavailableWarned) {
                return;
            }
            this._highPrecisionUnavailableWarned = true;

            $.console.warn(
                "FlexRenderer: HIGH-PRECISION RENDER TARGET UNAVAILABLE. " +
                "precision 'float16' was requested but neither EXT_color_buffer_half_float nor " +
                "EXT_color_buffer_float is supported by this WebGL context. Falling back to RGBA8: " +
                "float tile data will be QUANTIZED to 8 bits and CLAMPED to [0,1]. " +
                "Rendered values are NOT quantitatively valid."
            );
        }

        /**
         * Re-resolve the color target precision and, if it changed, rebuild what depends on it.
         *
         * Precision is baked into the compiled GLSL of both passes (a mediump `sampler2DArray`
         * re-clamps RGBA16F samples, so fixing only the first pass is not enough), and into the
         * offscreen texture storage format — all three must move together.
         *
         * @param {object} [options]
         * @param {boolean} [options.reallocate=true] if false, the caller reallocates the offscreen
         *      textures itself right after (used from setDimensions and from the constructor)
         * @param {string} [options.skipKey] program key the caller is already (re)registering
         * @return {boolean} true if the resolved precision changed
         * @private
         */
        _applyColorTargetPrecision({ reallocate = true, skipKey = undefined } = {}) {
            if (this._applyingColorPrecision) {
                return false;
            }

            const next = this._resolveColorTargetPrecision();
            if (next === this._colorTargetPrecision) {
                return false;
            }

            this._colorTargetPrecision = next;

            if (!this.backend) {
                return true;
            }

            this._applyingColorPrecision = true;
            try {
                for (const key of [this.backend.firstPassProgramKey, this.backend.secondPassProgramKey]) {
                    if (key && key !== skipKey && this._programImplementations[key]) {
                        try {
                            this.registerProgram(null, key);
                        } catch (e) {
                            // registerProgram() calls this from its own prologue, so an escaping
                            // throw here would abort the registration of a different pass. The
                            // program that failed keeps its previous build and keeps rendering.
                            $.console.error(`$.FlexRenderer: precision change could not rebuild ` +
                                `program "${key}"; it keeps rendering at the previous precision.`, e);
                        }
                    }
                }

                // Rebuilding the first-pass program destroys its offscreen textures; recreate them
                // unless the caller is about to do it anyway.
                if (reallocate && this._renderWidth && this._renderHeight) {
                    this.backend.setDimensions(
                        this._renderX,
                        this._renderY,
                        this._renderWidth,
                        this._renderHeight,
                        this._renderLevels,
                        this._renderTiledImageCount
                    );
                }
            } finally {
                this._applyingColorPrecision = false;
            }

            return true;
        }

        /**
         * Set viewer background color, supports #RGBA or #RGB syntax. Note that setting the value
         * does not do anything until you recompile the shaders and should be done as early as possible,
         * at best using the constructor options.
         * @param (background)
         */
        setBackground(background) {
            this._background = background || '#00000000';
        }

        /**
         * Whether the FlexRenderer creates HTML elements in the DOM for ShaderLayers' controls.
         * @return {Boolean}
         *
         * @instance
         * @memberof FlexRenderer
         */
        supportsHtmlControls() {
            return typeof this.htmlHandler === "function";
        }

        /**
         * Enable or disable rendering of first-pass diagnostic tiles.
         *
         * This controls only whether provided diagnostic tiles are drawn. It does
         * not change first-pass package construction and does not rebuild WebGL
         * programs.
         *
         * @param {boolean} enabled
         * @param {object} [options={}]
         * @param {boolean} [options.redraw=true] request a redraw after changing the setting
         * @return {boolean} Current diagnostic rendering state.
         */
        setRenderDiagnostics(enabled, options = {}) {
            const current = enabled !== false;

            if (this._renderDiagnostics === current) {
                return this.getRenderDiagnostics();
            }

            this._renderDiagnostics = current;

            if (options.redraw !== false) {
                this._requestRedraw();
            }

            return this.getRenderDiagnostics();
        }

        /**
         * Return whether first-pass diagnostic tiles should be rendered when provided.
         *
         * @return {boolean}
         */
        getRenderDiagnostics() {
            return this._renderDiagnostics !== false;
        }

        /**
         * Set how the first pass samples tiles drawn smaller than their texture resolution.
         *
         * `default` takes a single tap. `max` takes the per-channel maximum over the screen
         * pixel's texel footprint (up to 4x4 taps), so small bright features on a dark
         * background do not vanish when zoomed out. Only minified tiles pay the extra taps.
         * The value is a uniform, so changing it neither rebuilds programs nor re-uploads tiles.
         *
         * @param {"default"|"max"} mode
         * @param {object} [options={}]
         * @param {boolean} [options.redraw=true] request a redraw after changing the setting
         * @return {"default"|"max"} Current minification filter.
         */
        setMinificationFilter(mode, options = {}) {
            const current = mode === "max" ? "max" : "default";

            if (this._minificationFilter === current) {
                return current;
            }

            this._minificationFilter = current;

            if (options.redraw !== false) {
                this._requestRedraw();
            }

            return current;
        }

        /**
         * Return the first-pass minification filter.
         *
         * @return {"default"|"max"}
         */
        getMinificationFilter() {
            return this._minificationFilter === "max" ? "max" : "default";
        }

        /**
         * Prepare bitmap-like tile data as a backend-owned render resource.
         *
         * This method is renderer-neutral and does not inspect OpenSeadragon
         * tiles, TiledImages, viewports, or tile caches. Concrete upload,
         * decode, taint/security classification, and cleanup behavior are owned
         * by the active backend.
         *
         * @param {PrepareBitmapTileOptions} options - Bitmap tile preparation options.
         * @returns {Promise<PreparedRasterTileResult>} Preparation result.
         */
        async prepareBitmapTile(options = {}) {
            if (!this.backend || typeof this.backend.prepareBitmapTile !== "function") {
                return {
                    ok: false,
                    reason: "unsupported-data",
                    error: new Error("Active backend does not support bitmap tile preparation.")
                };
            }

            return this.backend.prepareBitmapTile(options);
        }

        /**
         * Prepare GPU texture-set tile data as a backend-owned render resource.
         *
         * This method is renderer-neutral and delegates concrete payload
         * validation, upload, and cleanup behavior to the active backend.
         *
         * @param {PrepareGpuTextureTileOptions} options - GPU texture-set preparation options.
         * @returns {Promise<PreparedRasterTileResult>} Preparation result.
         */
        async prepareGpuTextureTile(options = {}) {
            if (!this.backend || typeof this.backend.prepareGpuTextureTile !== "function") {
                return {
                    ok: false,
                    reason: "unsupported-data",
                    error: new Error("Active backend does not support GPU texture tile preparation.")
                };
            }

            return this.backend.prepareGpuTextureTile(options);
        }

        /**
         * Prepare vector mesh tile data as backend-owned render resources.
         *
         * This method is renderer-neutral and delegates concrete buffer/resource
         * creation to the active backend.
         *
         * @param {PrepareVectorTileOptions} options - Vector tile preparation options.
         * @returns {Promise<PreparedVectorTileResult>} Preparation result.
         */
        async prepareVectorTile(options = {}) {
            if (!this.backend || typeof this.backend.prepareVectorTile !== "function") {
                return {
                    ok: false,
                    reason: "unsupported-data",
                    error: new Error("Active backend does not support vector tile preparation.")
                };
            }

            return this.backend.prepareVectorTile(options);
        }

        /**
         * Release a backend-owned prepared tile resource.
         *
         * Callers that store resources returned by `prepareBitmapTile(...)`,
         * `prepareGpuTextureTile(...)`, or `prepareVectorTile(...)` must release
         * them through this method rather than touching backend internals directly.
         *
         * @param {*} resource - Backend-owned prepared tile resource.
         * @returns {void}
         */
        releasePreparedTileResource(resource) {
            if (!resource || !this.backend || typeof this.backend.releasePreparedTileResource !== "function") {
                return;
            }

            this.backend.releasePreparedTileResource(resource);
        }

        /**
         * Render the first pass into renderer-owned intermediate output.
         *
         * The first pass consumes renderer-ready source packages, selects the
         * backend first-pass program, loads it when required, renders source/tile
         * data into intermediate color and stencil outputs, stores the result as
         * renderer-owned first-pass state, and returns the render output descriptor.
         *
         * This method does not collect OpenSeadragon tiles. `FlexDrawer` is
         * responsible for adapting OpenSeadragon tile/cache state into
         * `FPRenderPackage` objects before calling this method directly or through
         * `OpenSeadragon.FlexRenderer#render`.
         *
         * @param {Array<FPRenderPackage>} source - First-pass render packages.
         * @returns {RenderOutput} Renderer-owned first-pass output descriptor.
         * @throws {TypeError} Thrown when `source` is not an array.
         *
         * @instance
         * @memberof OpenSeadragon.FlexRenderer#
         */
        renderFirstPass(source) {
            if (!Array.isArray(source)) {
                throw new TypeError("$.FlexRenderer::renderFirstPass: source must be an array.");
            }

            const program = this._programImplementations[this.backend.firstPassProgramKey];

            if (this.useProgram(program, "first-pass")) {
                program.load();
            }

            const result = program.use(this.__firstPassResult, source, undefined);

            if (this.debug) {
                this._showOffscreenMatrix(result, {scale: 0.5, pad: 8});
            }

            this.__firstPassResult = result;
            return result;
        }

        /**
         * Render the second pass from the current first-pass output.
         *
         * The second pass consumes renderer-ready ShaderLayer packages, selects the
         * backend second-pass program, loads it when required, and renders the final
         * composed output from the renderer-owned first-pass result.
         *
         * If `renderArray` is empty, there are no ShaderLayer packages to compose.
         * In that case this method does not touch the active second-pass program and
         * returns a no-op `RenderOutput` descriptor.
         *
         * Responsibility split:
         * - the renderer owns inspector state and decides whether the active
         *   inspector mode can be executed inline in the normal second pass;
         * - reveal modes stay in the normal second-pass program;
         * - lens mode may delegate to the backend-specific inspector compositor path.
         *
         * @param {Array<SPRenderPackage>} renderArray - Second-pass render packages.
         * @param {object|undefined} [options=undefined] - Optional backend-specific render options.
         * @returns {RenderOutput} Second-pass render output descriptor. Empty render arrays return a no-op descriptor with `rendered: false`.
         * @throws {TypeError} Thrown when `renderArray` is not an array.
         *
         * @instance
         * @memberof OpenSeadragon.FlexRenderer#
         */
        renderSecondPass(renderArray, options = undefined) {
            if (!Array.isArray(renderArray)) {
                throw new TypeError("$.FlexRenderer::renderSecondPass: renderArray must be an array.");
            }

            if (!renderArray.length) {
                return {
                    textureDepth: 0,
                    stencilDepth: 0,
                    texture: undefined,
                    stencil: undefined,
                    rendered: false,
                    pass: "second-pass",
                    reason: "empty-render-array"
                };
            }

            if (this.backend && typeof this.backend.processSecondPassWithInspector === "function") {
                const inspectorState = this.getInspectorState();
                if (inspectorState && inspectorState.enabled && inspectorState.mode === "lens-zoom") {
                    const inspectorResult = this.backend.processSecondPassWithInspector(renderArray, options);

                    return inspectorResult || {
                        textureDepth: 0,
                        stencilDepth: 0,
                        texture: undefined,
                        stencil: undefined,
                        rendered: true,
                        pass: "second-pass",
                        reason: "inspector-compositor-returned-no-output"
                    };
                }
            }

            const program = this._programImplementations[this.backend.secondPassProgramKey];

            if (this.useProgram(program, "second-pass")) {
                program.load(renderArray);
            }

            const result = program.use(this.__firstPassResult, renderArray, options);

            return result || {
                textureDepth: 0,
                stencilDepth: 0,
                texture: undefined,
                stencil: undefined,
                rendered: true,
                pass: "second-pass",
                reason: "second-pass-program-returned-no-output"
            };
        }

        /**
         * Render the second pass into this renderer's presentation canvas.
         *
         * `renderSecondPass(...)` renders into whatever framebuffer it is handed, which
         * defaults to the default one. That is the presentation canvas in private-context
         * mode, but in shared-context mode the presentation canvas is a separate 2D canvas
         * that only the color-target transfer ever writes - so a caller re-running only the
         * second pass gets a stale or blank picture there. This method encapsulates that
         * routing, exactly as `render(...)` does it, so a caller composing its own passes
         * does not have to branch on the context mode.
         *
         * Call `clearOutput()` first: this method does not clear, and with blending enabled
         * a second pass composites over whatever the surface already holds.
         *
         * An empty `renderArray` is not a no-op here. `renderSecondPass(...)` draws nothing
         * in that case, but in shared-context mode the transfer must still run, or the
         * presentation canvas keeps the previous pass while the color target - which
         * `clearOutput()` just zeroed - says otherwise.
         *
         * @param {Array<SPRenderPackage>} renderArray - Second-pass render packages.
         * @param {object} [options=undefined] - Optional backend-specific render options.
         *      `framebuffer`, `width` and `height` are supplied by this method in
         *      shared-context mode and must not be set by the caller.
         * @returns {RenderOutput} Second-pass render output descriptor.
         * @throws {TypeError} Thrown when `renderArray` is not an array.
         * @throws {Error} Thrown when a shared context's backend cannot present a color target.
         *
         * @instance
         * @memberof OpenSeadragon.FlexRenderer#
         */
        renderSecondPassToOutput(renderArray, options = undefined) {
            if (!this._sharedContextEntry) {
                this.__finalPassResult = this.renderSecondPass(renderArray, options);
                return this.__finalPassResult;
            }

            if (!this.backend || typeof this.backend.ensureColorTarget !== "function") {
                throw new Error("$.FlexRenderer::renderSecondPassToOutput: active backend does not support shared-context final color targets.");
            }

            if (typeof this.backend.presentColorTargetToCanvas !== "function") {
                throw new Error("$.FlexRenderer::renderSecondPassToOutput: active backend does not support shared-context presentation transfer.");
            }

            const width = Math.max(1, this._renderWidth || this.getPresentationCanvas().width || 1);
            const height = Math.max(1, this._renderHeight || this.getPresentationCanvas().height || 1);

            this._finalColorTarget = this.backend.ensureColorTarget(
                this._finalColorTarget,
                width,
                height,
                { filter: this.gl.LINEAR }
            );

            let result;

            if (Array.isArray(renderArray) && renderArray.length) {
                result = this.renderSecondPass(renderArray, $.extend(true, {}, options || {}, {
                    framebuffer: this._finalColorTarget.framebuffer,
                    width: width,
                    height: height
                }));
            } else {
                // Keeps the shape renderSecondPass returns for an empty array, so a caller
                // cannot tell the two entry points apart by their result.
                result = this.renderSecondPass([], options);
            }

            this.__finalPassResult = this._finalColorTarget;

            // Runs on the empty path too: the transfer is what makes the cleared target
            // visible on the presentation canvas.
            this._presentFinalColorTarget();

            this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);

            return result;
        }

        /**
         * Present `_finalColorTarget` on this renderer's 2D presentation canvas (shared-context
         * mode), choosing the transfer route per `presentationTransfer` and the per-context probe.
         *
         * @private
         * @returns {"blit-draw-image"|"read-pixels"|"none"}
         */
        _presentFinalColorTarget() {
            const entry = this._sharedContextEntry;
            const gl = this.gl;
            if (!entry || entry.lost || !gl || gl.isContextLost()) {
                this._presentationTransferMode = "none";
                return "none";
            }

            const backend = this.backend;
            const source = this.getWebGLCanvas();
            const requested = this._presentationTransfer;
            const state = entry.presentationTransferState ||
                (entry.presentationTransferState = { probed: false, blitAvailable: null, samples: null, reason: null });

            let transfer = "read-pixels";
            if (requested !== "read-pixels") {
                if (state.samples === null) {
                    state.samples = typeof backend.getDefaultFramebufferSamples === "function" ?
                        backend.getDefaultFramebufferSamples() : 1;
                }

                if (state.samples > 0) {
                    state.reason = "multisampled-default-framebuffer";
                    this._warnOnce("shared-presentation-multisampled",
                        `FlexRenderer shared context '${entry.key}': the default framebuffer is multisampled, ` +
                        `presentation falls back to readPixels.`);
                } else if (requested === "blit") {
                    transfer = "blit";
                } else {
                    if (!state.probed && typeof backend.canProbePresentationBlit === "function" &&
                        backend.canProbePresentationBlit(source)) {
                        const result = backend.probePresentationBlit(source);
                        state.probed = true;
                        state.blitAvailable = !!(result && result.ok);
                        state.reason = (result && result.reason) || null;
                        if (!state.blitAvailable) {
                            this._warnOnce("shared-presentation-blit-probe-failed",
                                `FlexRenderer shared context '${entry.key}': GPU presentation probe failed ` +
                                `(${state.reason}); presentation uses readPixels.`);
                        }
                    }
                    transfer = state.blitAvailable === true ? "blit" : "read-pixels";
                }
            }

            const mode = backend.presentColorTargetToCanvas(this._finalColorTarget, this.getPresentationCanvas(), {
                transfer: transfer,
                sourceCanvas: source
            }) || "none";

            this._presentationTransferMode = mode;
            return mode;
        }

        _warnOnce(key, message) {
            this._warningCounts[key] = (this._warningCounts[key] || 0) + 1;
            if (!this._warningsEmitted.has(key)) {
                this._warningsEmitted.add(key);
                $.console.warn(message);
            }
        }

        /**
         * Route the last shared-context frame took to the presentation canvas:
         * "blit-draw-image" (GPU), "read-pixels" (CPU readback) or "none" (nothing presented).
         * `null` before the first presentation and always for private-context renderers, whose
         * presentation canvas is the WebGL canvas itself. For diagnostics.
         * @type {"blit-draw-image"|"read-pixels"|"none"|null}
         */
        get presentationTransferMode() {
            return this._presentationTransferMode;
        }

        /**
         * The colour the presentation canvas is cleared to, as `[r, g, b, a]` in
         * `[0,1]`. A consumer rendering this scene offscreen must composite onto the
         * same backdrop, or a translucent layer blends toward a different colour than
         * it does on screen.
         *
         * @returns {number[]} a copy; mutating it does not change the renderer
         *
         * @instance
         * @memberof OpenSeadragon.FlexRenderer#
         */
        get presentationClearColor() {
            return this._presentationClearColor.slice();
        }

        /**
         * Clear the currently bound framebuffer to the presentation backdrop.
         *
         * Binds nothing and sets no viewport: the caller must already own the target.
         * Prefer `clearOutput()`, which resolves the target itself.
         *
         * @returns {void}
         * @private
         */
        _clearToPresentationBackdrop() {
            const [r, g, b, a] = this._presentationClearColor;
            this.gl.clearColor(r, g, b, a);
            this.gl.clear(this.gl.COLOR_BUFFER_BIT);
        }

        /**
         * Clear this renderer's output surface to the presentation backdrop.
         *
         * This is the "prepare a surface for a second pass" operation, and it is the only
         * supported way for an external caller to do it: it binds the target and sets the
         * viewport itself, because the caller cannot know what is currently bound. The
         * first-pass program leaves its offscreen framebuffer bound on exit, and
         * `renderSecondPass(...)` binds nothing at all on an empty render array, so
         * "whatever happens to be current" is not the canvas often enough to rely on.
         *
         * Unlike `clear()`, this does NOT drop `__firstPassResult` / `__finalPassResult`.
         * A caller that has just installed a first-pass result - the standalone
         * live-texture path steals one - must be able to wipe the output without losing
         * the input it is about to compose from.
         *
         * Which surface "output" means follows `render(...)` exactly:
         * - private context: the default framebuffer, which IS the presentation canvas,
         *   cleared to the presentation backdrop;
         * - shared context: the renderer-owned final color target, cleared to [0,0,0,0]
         *   the way `render(...)` clears it, plus the shared default framebuffer cleared
         *   to the backdrop. The shared default framebuffer is scratch owned by no single
         *   renderer and the durable output is the color target; clearing both leaves the
         *   surfaces in exactly the state `render(...)` leaves them in immediately before
         *   its second pass.
         *
         * Note that `gl.clear` is not viewport-scoped - this renderer never enables the
         * scissor test - so the clear covers the whole attached surface. The viewport is
         * set for the draw that follows, not for the clear.
         *
         * @returns {boolean} False when there was nothing to clear: no context, a lost
         *      context, or a zero-sized output.
         *
         * @instance
         * @memberof OpenSeadragon.FlexRenderer#
         */
        clearOutput() {
            const gl = this.gl;

            if (!gl || this._contextLost) {
                return false;
            }

            const sharedEntry = this._sharedContextEntry;

            if (sharedEntry && sharedEntry.lost) {
                return false;
            }

            const presentationCanvas = this.getPresentationCanvas();
            const width = Math.max(0, this._renderWidth || (presentationCanvas && presentationCanvas.width) || 0);
            const height = Math.max(0, this._renderHeight || (presentationCanvas && presentationCanvas.height) || 0);

            if (!width || !height) {
                return false;
            }

            if (sharedEntry && this.backend && typeof this.backend.ensureColorTarget === "function") {
                this._finalColorTarget = this.backend.ensureColorTarget(
                    this._finalColorTarget,
                    width,
                    height,
                    { filter: gl.LINEAR }
                );

                if (typeof this.backend.clearColorTarget === "function") {
                    // The same [0,0,0,0] render(...) uses: the backdrop is composited by the
                    // consumer of the presentation canvas, not baked into the target.
                    this.backend.clearColorTarget(this._finalColorTarget, [0, 0, 0, 0]);
                }
            }

            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(this._renderX || 0, this._renderY || 0, width, height);
            this._clearToPresentationBackdrop();

            return true;
        }

        /**
         * Render one prepared two-pass frame.
         *
         * This method accepts renderer-ready first-pass and second-pass packages and executes
         * the normal render sequence. It does not inspect OpenSeadragon viewers,
         * TiledImages, tile caches, or viewport objects.
         *
         * `FlexDrawer` remains responsible for adapting OpenSeadragon state into
         * the prepared frame. `FlexRenderer` remains responsible for executing the
         * render passes.
         *
         * The method deliberately returns nothing. Call `renderFirstPass(...)` or
         * `renderSecondPass(...)` directly when a pass output descriptor is needed.
         *
         * @param {RenderFrame} frame - Prepared render frame.
         * @param {RenderOptions} [options={}] - Render options.
         * @returns {void}
         * @throws {TypeError} Thrown when `frame`, `frame.firstPass`, or `frame.secondPass` has an invalid shape.
         *
         * @instance
         * @memberof OpenSeadragon.FlexRenderer#
         */
        render(frame, options = {}) {
            options = options || {};

            if (!frame || typeof frame !== "object") {
                throw new TypeError("$.FlexRenderer::render: frame must be an object.");
            }

            if (!Array.isArray(frame.firstPass)) {
                throw new TypeError("$.FlexRenderer::render: frame.firstPass must be an array.");
            }

            if (!Array.isArray(frame.secondPass)) {
                throw new TypeError("$.FlexRenderer::render: frame.secondPass must be an array.");
            }

            const sharedEntry = this._sharedContextEntry;

            if (!sharedEntry) {
                // clearOutput, not _clearToPresentationBackdrop: the previous frame does not
                // reliably leave the default framebuffer bound. The first-pass program never
                // rebinds on exit, and renderSecondPass binds nothing on an empty render
                // array, so a bare clear here can land on the offscreen color attachment.
                this.clearOutput();

                this.renderFirstPass(frame.firstPass);
                this.__finalPassResult = this.renderSecondPass(frame.secondPass, options.secondPassOptions);

                this.gl.finish();
                return;
            }

            if (sharedEntry.lost || this._contextLost) {
                sharedEntry.contextLostSkipCount++;
                this._warningCounts["shared-context-lost-render-skip"] =
                    (this._warningCounts["shared-context-lost-render-skip"] || 0) + 1;

                if (!this._warningsEmitted.has("shared-context-lost-render-skip")) {
                    this._warningsEmitted.add("shared-context-lost-render-skip");
                    $.console.warn(
                        `FlexRenderer shared context '${sharedEntry.key}' is lost; skipping renderer '${this.id}'.`
                    );
                }

                this.__firstPassResult = null;
                this.__finalPassResult = null;
                return;
            }

            if (sharedEntry.busy) {
                sharedEntry.busySkipCount++;
                this._warningCounts["shared-context-busy-render-skip"] =
                    (this._warningCounts["shared-context-busy-render-skip"] || 0) + 1;

                const activeRenderer = sharedEntry.activeRenderer;
                const message =
                    `FlexRenderer shared context '${sharedEntry.key}' is already rendering ` +
                    `'${activeRenderer ? activeRenderer.id : "unknown"}'; skipping renderer '${this.id}'.`;

                if (this.debug || this._sharedContextBusyPolicy === "throw") {
                    throw new Error(message);
                }

                if (!this._warningsEmitted.has("shared-context-busy-render-skip")) {
                    this._warningsEmitted.add("shared-context-busy-render-skip");
                    $.console.warn(message);
                }

                return;
            }

            sharedEntry.busy = true;
            sharedEntry.activeRenderer = this;

            try {
                const width = Math.max(1, this._renderWidth || this.getPresentationCanvas().width || 1);
                const height = Math.max(1, this._renderHeight || this.getPresentationCanvas().height || 1);

                if (!this.backend || typeof this.backend.ensureColorTarget !== "function") {
                    throw new Error("$.FlexRenderer::render: active backend does not support shared-context final color targets.");
                }

                if (!this.backend || typeof this.backend.presentColorTargetToCanvas !== "function") {
                    throw new Error("$.FlexRenderer::render: active backend does not support shared-context presentation transfer.");
                }

                this._finalColorTarget = this.backend.ensureColorTarget(
                    this._finalColorTarget,
                    width,
                    height,
                    { filter: this.gl.LINEAR }
                );

                this.clearOutput();

                this.renderFirstPass(frame.firstPass);

                if (typeof this.backend.clearColorTarget === "function") {
                    this.backend.clearColorTarget(this._finalColorTarget, [0, 0, 0, 0]);
                }

                if (frame.secondPass.length) {
                    this.renderSecondPass(frame.secondPass, $.extend(true, {}, options.secondPassOptions || {}, {
                        framebuffer: this._finalColorTarget.framebuffer,
                        width: width,
                        height: height
                    }));
                }

                this.__finalPassResult = this._finalColorTarget;

                // No gl.finish() here: every renderer on the shared context issues its commands in
                // order on the one context, readPixels already synchronizes, and drawImage() of a
                // WebGL canvas snapshots its drawing buffer at call time.
                this._presentFinalColorTarget();
            } finally {
                this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);

                if (this.webglVersion === "2.0" && typeof this.gl.bindVertexArray === "function") {
                    this.gl.bindVertexArray(null);
                }

                sharedEntry.activeRenderer = null;
                sharedEntry.busy = false;
            }
        }

        /**
         * Clear the renderer-owned visible output.
         *
         * This is used when the owning drawer has no renderer-ready frame to submit,
         * for example when the OpenSeadragon world is empty or when no ShaderLayer
         * contributes a second-pass output.
         *
         * This drops `__firstPassResult` and `__finalPassResult`, and in shared-context
         * mode clears the presentation canvas to fully transparent rather than to the
         * backdrop. A caller that wants a clean surface to render a second pass into -
         * and that must keep the pass results it just installed - wants `clearOutput()`.
         *
         * @returns {void}
         */
        clear() {
            this.__firstPassResult = null;
            this.__finalPassResult = null;

            if (this._sharedContextEntry) {
                const canvas = this.getPresentationCanvas();

                if (!canvas || !canvas.width || !canvas.height) {
                    return;
                }

                const context = canvas.getContext("2d");
                if (context) {
                    context.clearRect(0, 0, canvas.width, canvas.height);
                }

                return;
            }

            const canvas = this.getWebGLCanvas();

            if (!this.gl || !canvas || !canvas.width || !canvas.height) {
                return;
            }

            this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
            this.gl.viewport(0, 0, canvas.width, canvas.height);
            this._clearToPresentationBackdrop();
            this.gl.finish();
        }

        /**
         * Create and load the new WebGLProgram based on ShaderLayers and their controls.
         * @param {OpenSeadragon.FlexRenderer.Program} program
         * @param {String} [key] optional ID for the program to use
         * @return {String} ID for the program it was registered with
         *
         * @instance
         * @protected
         * @memberof FlexRenderer
         */
        registerProgram(program, key = undefined) {
            key = key || String(Date.now());

            // A shader config may have just switched the required precision. Resolve it here so
            // the program built below already carries the matching qualifiers; re-entrancy is
            // blocked internally, so the rebuild this may trigger does not recurse.
            this._applyColorTargetPrecision({ skipKey: key });

            if (!program) {
                program = this._programImplementations[key];
            }

            // The currently linked program, if any, is left alone until the replacement links.
            // Deleting first meant a failed link destroyed the working program (and its VAO)
            // while every uniform location cached on the JS instance still pointed at it, since
            // `created()` -- the only place locations are re-queried -- runs on success only.
            // The result was "INVALID_OPERATION: uniform4f: location is not from the associated
            // program" on every subsequent frame, with nothing to re-link on its own.
            // `build()` and `setBackground()` never read `webGLProgram`, so the old one can stay
            // assigned throughout.
            const previous = this._programImplementations[key];

            // TODO inner control type udpates are not checked here (this todo comment might be outdated, verify)
            const reinstantiateIfTypeChanged = (shaderId, shader, parent) => {
                const config = shader.getConfig();
                let current = shader;
                if (current.constructor.type() !== config.type) {
                    const NewShader = $.FlexRenderer.ShaderLayerRegistry.get(config.type);
                    if (NewShader) {
                        // Drop orphan params from the previous shader type before re-instantiation,
                        // otherwise stale keys (color, threshold, connect, incompatible use_channelN, ...)
                        // ride along and trigger parseChannel warnings or sample()-time incompatibilities.
                        this._sanitizeShaderParams(config, NewShader);
                    }
                    if (parent) {
                        const previous = parent.shaderLayers[shaderId];
                        current = parent.createShaderLayer(shaderId, config);
                        parent.shaderLayers[shaderId] = current;
                        if (previous && previous !== current) {
                            try {
                                previous.destroy();
                            } catch (e) {
                                $.console.warn(`Shader ${shaderId} destroy() during type change failed.`, e);
                            }
                        }
                    } else {
                        this.createShaderLayer(shaderId, config, false);
                        current = this._shaders[shaderId];
                    }
                }
                if (current && current.shaderLayers && current.shaderLayerOrder) {
                    for (const childId of current.shaderLayerOrder) {
                        const child = current.shaderLayers[childId];
                        if (child) {
                            reinstantiateIfTypeChanged(childId, child, current);
                        }
                    }
                }
            };
            for (let shaderId in this._shaders) {
                reinstantiateIfTypeChanged(shaderId, this._shaders[shaderId], null);
            }
            // Needs reference early: setBackground() writes _bgColor onto the registered instance,
            // which build() then bakes into the GLSL.
            this._programImplementations[key] = program;
            let webglProgram;
            try {
                this.backend.setBackground(this._background);

                // Building with an empty order over a non-empty shader set is always a bug, and it used
                // to present as a white canvas with no diagnostic at all: the program links, the layer
                // list looks right, and only a per-frame GL_INVALID_OPERATION hints at it. Say it here,
                // where both halves of the contradiction are in scope.
                const buildOrder = this.getShaderLayerOrder();
                const registeredIds = Object.keys(this._shaders);
                if (!buildOrder.length && registeredIds.length) {
                    $.console.error(`$.FlexRenderer: program '${key}' is being built with an EMPTY ` +
                        `render order while ${registeredIds.length} shader layer(s) are registered ` +
                        `(${registeredIds.join(", ")}). Nothing will be composed and the output will ` +
                        `be the background colour. Check what last called setShaderLayerOrder().`);
                }

                program.build(this._shaders, buildOrder);

                // Check the fragment uniform budget before the driver does. Left to the driver this
                // surfaces as a bare "LINK: FRAGMENT shader uniforms count exceeds
                // MAX_FRAGMENT_UNIFORM_VECTORS(256)" with no indication of which declarations are
                // responsible — and only on the devices that are too small, which are rarely the ones
                // being developed on.
                const uniformBudget = this.backend && this.backend.maxFragmentUniformVectors;
                if (uniformBudget && typeof program.fragmentShader === "string") {
                    const estimate = $.FlexRenderer.WebGLImplementation
                        .estimateFragmentUniformVectors(program.fragmentShader);
                    program.__uniformVectorEstimate = estimate;

                    if (estimate.total > uniformBudget) {
                        const worst = estimate.items.slice(0, 8)
                            .map(item => `    ${String(item.vectors).padStart(4)}  ${item.type} ${item.name}` +
                                `${item.length > 1 ? `[${item.length}]` : ""}`)
                            .join("\n");
                        $.console.error(
                            `[FlexRenderer] Program "${key}" declares ~${estimate.total} fragment uniform ` +
                            `vectors but this device allows ${uniformBudget}; the link is expected to fail.\n` +
                            `Largest consumers:\n${worst}\n` +
                            `Reduce the number of shader layers, or the number of colormap / ` +
                            `advanced_slider controls — those are the largest per-control consumers.`
                        );
                    }
                }

                const errMsg = program.getValidateErrorMessage();
                if (errMsg) {
                    // Nothing has been created yet and the previously linked program is untouched;
                    // it keeps rendering while the caller decides what to do.
                    throw new Error(errMsg);
                }

                webglProgram = this.gl.createProgram();
                if (!$.FlexRenderer.WebGLImplementation._compileProgram(
                    webglProgram, this.gl, program, $.console.error, this.debug
                )) {
                    this.gl.deleteProgram(webglProgram);
                    throw new Error(`$.FlexRenderer::registerProgram: program "${key}" failed to compile or ` +
                        `link; the previously linked program is kept. See the COMPILE/LINK log above.`);
                }
            } catch (e) {
                // A failed build changes nothing: when a fresh instance was handed in for an
                // occupied key, the map must keep naming the one whose program is still linked,
                // not the unlinked replacement.
                if (previous === undefined) {
                    delete this._programImplementations[key];
                } else {
                    this._programImplementations[key] = previous;
                }
                throw e;
            }

            // Linked: only now is the old implementation expendable. deleteProgram() looks the
            // implementation up by key, so point the map back at it -- `previous` is usually the
            // same instance being re-registered, but a caller may also hand in a fresh one for an
            // occupied key. It nulls `_program` and the map entry, both restored below.
            if (previous) {
                this._programImplementations[key] = previous;
                this.deleteProgram(key);
            }
            program._webGLProgram = webglProgram;
            program._justCreated = true;
            // Used also to re-compile, set requiresLoad to true
            program.requiresLoad = true;
            this._programImplementations[key] = program;

            this._bindGLProgram(webglProgram);
            const canvas = this.getWebGLCanvas();
            program.created(canvas.width, canvas.height);
            return key;
        }

        /**
         * The object that records which WebGLProgram is currently bound. In shared-context mode
         * that fact belongs to the context, not to any single renderer; when this renderer owns
         * its context alone the renderer itself is the slot.
         * @return {Object}
         * @private
         */
        _glProgramSlot() {
            return this._sharedContextEntry || this;
        }

        /**
         * Bind a WebGLProgram and record it on the GL context.
         *
         * CURRENT_PROGRAM is context-global while every renderer keeps its own `_program` belief.
         * Each place that reconciled the two by hand was a future stale-location bug, so the
         * binding is tracked in exactly one place instead.
         *
         * @param {WebGLProgram} webGLProgram
         * @return {boolean} true if the binding actually changed
         * @private
         */
        _bindGLProgram(webGLProgram) {
            const slot = this._glProgramSlot();
            if (slot.__currentGLProgram === webGLProgram) {
                return false;
            }
            this.gl.useProgram(webGLProgram);
            slot.__currentGLProgram = webGLProgram;

            // The slot can only go stale if something calls gl.useProgram on this context behind
            // the renderer's back — external code on a shared context, or a test. Say so loudly
            // rather than letting it surface as "location is not from the associated program".
            if (this.debug && this.gl.getParameter(this.gl.CURRENT_PROGRAM) !== webGLProgram) {
                $.console.error("$.FlexRenderer::_bindGLProgram: CURRENT_PROGRAM did not follow the " +
                    "bind. The program is most likely not linked, or the context was changed externally.");
            }
            return true;
        }

        /**
         * Forget the recorded binding if it names this program. Called when the program is about
         * to stop existing; the next _bindGLProgram() then re-issues the GL call rather than
         * comparing against a deleted object.
         * @param {WebGLProgram} webGLProgram
         * @private
         */
        _forgetGLProgram(webGLProgram) {
            const slot = this._glProgramSlot();
            if (webGLProgram && slot.__currentGLProgram === webGLProgram) {
                slot.__currentGLProgram = null;
            }
        }

        /**
         * Switch program
         * @param {OpenSeadragon.FlexRenderer.Program|string} program instance or program key to use
         * @param {string} name "first-pass" or "second-pass"
         * @return {boolean} false if update is not necessary, true if update was necessary -- updates
         * are initialization steps taken once after program is first loaded (after compilation)
         * or when explicitly re-requested
         */
        useProgram(program, name) {
            if (!(program instanceof $.FlexRenderer.Program)) {
                program = this.getProgram(program);
            }

            if (!program || !program.webGLProgram) {
                throw new Error("$.FlexRenderer::useProgram: invalid program.");
            }

            const reused = !program._justCreated;

            if (this._program) {
                if (this.running && this._program === program && reused) {
                    // Do not trust renderer-local `_program` as proof that WebGL has this
                    // program currently bound. In shared-context mode, another renderer may
                    // have changed the context-global CURRENT_PROGRAM. `registerProgram()`
                    // can also change CURRENT_PROGRAM without updating `_program`.
                    //
                    // We still return false so callers skip program.load(...), but we must
                    // re-bind before any subsequent uniform uploads. `_bindGLProgram` tracks the
                    // binding per context, so this costs a comparison when nothing moved.
                    this._bindGLProgram(program.webGLProgram);
                    return false;
                }

                this._program.unload();
            }

            this._program = program;
            this._bindGLProgram(program.webGLProgram);

            const needsUpdate = this._program.requiresLoad;
            this._program.requiresLoad = false;
            if (needsUpdate) {
                /**
                 * todo better docs
                 * Fired after program has been switched to (initially or when changed).
                 * The event happens BEFORE JS logics executes within ShaderLayers.
                 * @event program-used
                 */
                this.raiseEvent('program-used', {
                    name: name,
                    program: program,
                    shaderLayers: this._shaders,
                });

                // initialize ShaderLayer's controls:
                //      - set their values to default,
                //      - if interactive register event handlers to their corresponding DOM elements created in the previous step

                //todo a bit dirty.. consider events / consider doing within webgl context
                if (name === "second-pass") {
                    // generate HTML elements for ShaderLayer's controls and put them into the DOM
                    try {
                        if (this.htmlHandler) {
                            this.htmlReset();

                            this.forEachShaderLayerWithContext(
                                this._shaders,
                                this.getShaderLayerOrder(),
                                (shaderLayer, shaderId, shaderConfig, htmlContext) => {
                                    this.htmlHandler(
                                        shaderLayer,
                                        shaderConfig,
                                        htmlContext
                                    );
                                }
                            );

                            this.raiseEvent('html-controls-created', {
                                name: name,
                                program: program,
                                shaderLayers: this._shaders,
                            });
                        }
                    } catch (e) {
                        $.console.warn(`Second pass HTML controls error: shader controls might not be interactive.`, e);
                    }

                    // Must run even when the HTML step threw: requiresLoad is already consumed, so this
                    // is the only init the controls get, and an uninitialized control uploads an
                    // undefined uniform value on every draw.
                    for (const shaderId in this._shaders) {
                        try {
                            this._shaders[shaderId].init();
                        } catch (e) {
                            $.console.warn(`Shader ${shaderId} init(). The shader control will not work.`, e);
                        }
                    }
                }
            }

            program._justCreated = false;

            if (!this.running) {
                this.running = true;
            }

            return needsUpdate;
        }

        /**
         *
         * @param {string} programKey
         * @return {OpenSeadragon.FlexRenderer.Program}
         */
        getProgram(programKey) {
            return this._programImplementations[programKey];
        }

        /**
         *
         * @param {string} key program key to delete
         */
        deleteProgram(key) {
            const implementation = this._programImplementations[key];
            if (!implementation) {
                return;
            }
            if (this._program === implementation) {
                this._program = null;
            }
            implementation.unload();
            implementation.destroy();
            this._forgetGLProgram(implementation._webGLProgram);
            this.gl.deleteProgram(implementation._webGLProgram);
            this.__firstPassResult = null;
            this.__finalPassResult = null;
            this._programImplementations[key] = null;
        }

        /**
         * Create and initialize new ShaderLayer instance and its controls.
         *
         * @param id
         * @param {ShaderLayerConfig} config - object bound to a concrete ShaderLayer instance
         * @param {boolean} [copyConfig=false] - if true, deep copy of the config is used to avoid modification of the parameter
         * @returns {ShaderLayer} A new ShaderLayer instance.
         */
        createShaderLayer(id, config, copyConfig = false) {
            id = $.FlexRenderer.sanitizeKey(id);

            const ShaderLayerClass = $.FlexRenderer.ShaderLayerRegistry.get(config.type);
            if (!ShaderLayerClass) {
                throw new Error(`$.FlexRenderer::createShaderLayer: Unknown shader type '${config.type}'!`);
            }

            const defaultConfig = {
                id: id,
                name: "Layer",
                type: "identity",
                visible: 1,
                tiledImages: [],
                params: {},
                cache: {},
            };

            if (copyConfig) {
                // Deep copy to avoid modification propagation
                config = $.extend(true, defaultConfig, config);
            } else {
                // Ensure we keep references where possible -> this will make shader object within drawers (e.g. navigator VS main)
                for (let propName in defaultConfig) {
                    if (config[propName] === undefined) {
                        config[propName] = defaultConfig[propName];
                    }
                }
            }

            // Wrapper shaders (time-series, channel-series) lift legacy top-level settings into
            // `params` in their normalizeConfig(). Until this call existed, only the standalone
            // runtime normalised: the drawer path (overrideConfigureAll -> createShaderLayer), the
            // configurator preview, refreshShaderLayer and group children all skipped it, and those
            // configs worked only because readWrapperParam() silently fell back to the top level.
            // With that fallback gone this is the single choke point that keeps them working, and it
            // recurses into `shaders` so nested group children are covered too. Idempotent: the
            // hoist is guarded on the top-level key still being present.
            config = $.FlexRenderer.normalizeShaderConfig(config, { source: "create-shader-layer" }) || config;

            if (this._shaders[id]) {
                this.removeShader(id);
            }

            // TODO a bit dirty approach, make the program key usable from outside
            const shader = new ShaderLayerClass(id, {
                shaderConfig: config,
                backend: this.backend,
                params: config.params,
                interactive: this.interactive,

                // callback to re-render the viewport; guarded because control listeners and
                // debounce timers can outlive this renderer
                invalidate: () => this._requestRedraw(),
                // callback to rebuild the WebGL program
                rebuild: () => {
                    try {
                        this.registerProgram(null, this.backend.secondPassProgramKey);
                    } catch (e) {
                        // Reached from control event handlers; a throw here would escape into
                        // arbitrary UI code. The previously linked program keeps rendering.
                        $.console.error(`$.FlexRenderer: shader '${id}' requested a program rebuild ` +
                            `that failed; the previous program is kept.`, e);
                        this.notifyProgramBuildFailed(this.backend.secondPassProgramKey, e,
                            "shader-rebuild-callback");
                    }
                },
                // callback to recreate the shader when control topology changes
                refresh: () => {
                    this.refreshShaderLayer(id, { rebuildProgram: true });
                },
                // callback to reinitialize the drawer; NOT USED
                refetch: this.refetchCallback
            });

            try {
                this._shaders[id] = shader;
                shader.construct();
                return shader;
            } catch (e) {
                delete this._shaders[id];
                console.error(`Failed to construct shader '${id}' (${config.type}).`, e, config);
                return undefined;
            }
        }

        getAllShaders() {
            return this._shaders;
        }

        getShaderLayer(id) {
            id = $.FlexRenderer.sanitizeKey(id);
            return this._shaders[id] || this._findNestedShaderLayer(id);
        }

        _findNestedShaderLayer(sanitizedId) {
            const walk = (map) => {
                if (!map) {
                    return null;
                }
                for (const cid in map) {
                    const s = map[cid];
                    if (!s) {
                        continue;
                    }
                    if (cid === sanitizedId) {
                        return s;
                    }
                    if (s.shaderLayers) {
                        const r = walk(s.shaderLayers);
                        if (r) {
                            return r;
                        }
                    }
                }
                return null;
            };
            for (const id in this._shaders) {
                const s = this._shaders[id];
                if (s && s.shaderLayers) {
                    const r = walk(s.shaderLayers);
                    if (r) {
                        return r;
                    }
                }
            }
            return null;
        }

        getShaderLayerConfig(id) {
            const shader = this.getShaderLayer(id);
            if (shader) {
                return shader.getConfig();
            }
            return undefined;
        }

        /**
         * Return whether a module graph output can be prepared for preview rendering.
         *
         * This checks the derived output subgraph, output type, and source-backed
         * requirement. It does not inspect OpenSeadragon tile readiness; adapters or
         * preview providers should still check that active source data can be rendered.
         *
         * @param {object} options - Preview target options.
         * @param {string} [options.shaderLayerId] - Live modular ShaderLayer id.
         * @param {ShaderLayer} [options.shaderLayer] - Live modular ShaderLayer instance.
         * @param {ShaderLayerConfig} [options.shaderConfig] - Modular ShaderLayer config to clone.
         * @param {object} options.graphConfig - Draft module graph config.
         * @param {string} options.nodeId - Target module node id.
         * @param {string} options.output - Target module output name.
         * @param {string} [options.outputType] - Target module output value type.
         * @param {ShaderLayer|object} [options.owner] - Owner used for graph analysis.
         * @returns {boolean} True when the preview config can be created.
         */
        canPreviewModuleGraphOutput(options = {}) {
            return this.createModuleGraphOutputPreviewConfig(options).ok === true;
        }

        /**
         * Create a temporary modular ShaderLayer configuration for one module output preview.
         *
         * The returned configuration is intended for an isolated preview render path. It
         * does not mutate the live ShaderLayer, live renderer shader map, or draft graph.
         *
         * @param {object} options - Preview target options.
         * @param {string} [options.shaderLayerId] - Live modular ShaderLayer id.
         * @param {ShaderLayer} [options.shaderLayer] - Live modular ShaderLayer instance.
         * @param {ShaderLayerConfig} [options.shaderConfig] - Modular ShaderLayer config to clone.
         * @param {object} options.graphConfig - Draft module graph config.
         * @param {string} options.nodeId - Target module node id.
         * @param {string} options.output - Target module output name.
         * @param {string} [options.outputType] - Target module output value type.
         * @param {ShaderLayer|object} [options.owner] - Owner used for graph analysis.
         * @param {string} [options.previewShaderId] - Optional shader id for the generated preview layer.
         * @returns {object} Structured preview config result.
         */
        createModuleGraphOutputPreviewConfig(options = {}) {
            const shaderLayer = options.shaderLayer ||
                (options.shaderLayerId ? this.getShaderLayer(options.shaderLayerId) : null);
            const shaderConfig = options.shaderConfig ||
                (shaderLayer && typeof shaderLayer.getConfig === "function" ? shaderLayer.getConfig() : null);

            if (!shaderConfig || shaderConfig.type !== "modular") {
                return {
                    ok: false,
                    reason: "not-modular-shader-layer",
                    message: "Module output previews require a modular ShaderLayer config.",
                    diagnostics: []
                };
            }

            if (!options.graphConfig || typeof options.graphConfig !== "object" || Array.isArray(options.graphConfig)) {
                return {
                    ok: false,
                    reason: "invalid-preview-graph",
                    message: "Module output preview requires a graphConfig object.",
                    diagnostics: []
                };
            }

            const nodeId = String(options.nodeId || "");
            const output = String(options.output || "");

            if (!nodeId || !output) {
                return {
                    ok: false,
                    reason: "invalid-preview-target",
                    message: "Module output preview requires nodeId and output.",
                    diagnostics: []
                };
            }

            if (!$.FlexRenderer.idPattern.test(nodeId) || !$.FlexRenderer.idPattern.test(output)) {
                return {
                    ok: false,
                    reason: "invalid-preview-target",
                    message: `Preview target '${nodeId}.${output}' is not GLSL-safe.`,
                    diagnostics: []
                };
            }

            const previewGraphConfig = $.extend(true, {}, options.graphConfig);
            previewGraphConfig.output = `${nodeId}.${output}`;

            const Analyzer = $.FlexRenderer.ShaderModuleGraphAnalyzer;

            if (!Analyzer || typeof Analyzer.analyze !== "function") {
                return {
                    ok: false,
                    reason: "graph-analyzer-unavailable",
                    message: "ShaderModuleGraphAnalyzer.analyze(...) is not available.",
                    diagnostics: []
                };
            }

            const owner = options.owner || shaderLayer || {
                id: "module_graph_preview",
                uid: "module_graph_preview",
                constructor: {
                    type: () => "modular"
                }
            };

            let analysis;

            try {
                analysis = Analyzer.analyze(owner, previewGraphConfig);
            } catch (error) {
                return {
                    ok: false,
                    reason: "graph-analysis-threw",
                    message: error && error.message ? error.message : String(error),
                    diagnostics: []
                };
            }

            const diagnostics = Array.isArray(analysis && analysis.diagnostics) ?
                analysis.diagnostics.slice() :
                [];

            if (!analysis || analysis.ok !== true || diagnostics.some(diagnostic => diagnostic && diagnostic.severity === "error")) {
                return {
                    ok: false,
                    reason: "invalid-preview-subgraph",
                    message: "The selected module output does not produce a valid preview subgraph.",
                    diagnostics
                };
            }

            const nodeAnalysis = analysis.partial &&
                analysis.partial.nodeAnalyses &&
                analysis.partial.nodeAnalyses[nodeId];
            const outputDefinition = nodeAnalysis &&
                nodeAnalysis.outputDefinitions &&
                nodeAnalysis.outputDefinitions[output];
            const outputType = options.outputType || (outputDefinition && outputDefinition.type) || "";

            if (!["bool", "int", "uint", "float", "vec2", "vec3", "vec4"].includes(outputType)) {
                return {
                    ok: false,
                    reason: "unsupported-preview-output-type",
                    message: `Module output '${nodeId}.${output}' has unsupported preview type '${outputType || "unknown"}'.`,
                    diagnostics
                };
            }

            const sourceDefinitions = analysis.partial && Array.isArray(analysis.partial.sourceDefinitions) ?
                analysis.partial.sourceDefinitions :
                [];
            const hasSourceRequirement = sourceDefinitions.some(source => {
                return source &&
                    (
                        Number(source.requiredChannelCount) > 0 ||
                        (Array.isArray(source.sampledChannels) && source.sampledChannels.length > 0)
                    );
            });

            if (!hasSourceRequirement) {
                return {
                    ok: false,
                    reason: "preview-output-not-source-backed",
                    message: `Module output '${nodeId}.${output}' is not backed by a source-sampling subgraph.`,
                    diagnostics
                };
            }

            const previewShaderId = $.FlexRenderer.sanitizeKey(
                options.previewShaderId ||
                `${shaderLayer && shaderLayer.id ? shaderLayer.id : "modular"}_preview`
            );
            const previewShaderConfig = $.extend(true, {}, shaderConfig);

            previewShaderConfig.name = `${shaderConfig.name || previewShaderId} preview`;
            previewShaderConfig.type = "modular";
            previewShaderConfig.visible = 1;
            previewShaderConfig.params = $.extend(true, {}, previewShaderConfig.params || {});
            previewShaderConfig.params.graph = previewGraphConfig;
            previewShaderConfig.params.__previewOutputType = outputType;
            previewShaderConfig.cache = {};

            return {
                ok: true,
                configuration: {
                    [previewShaderId]: previewShaderConfig
                },
                shaderOrder: [previewShaderId],
                graphConfig: previewGraphConfig,
                analysis,
                diagnostics,
                nodeId,
                output,
                outputType,
                shaderId: previewShaderId
            };
        }

        /**
         * Render a module graph output preview through an isolated preview path.
         *
         * The method derives the preview ShaderLayer config, computes a bounded preview
         * size, invokes the supplied isolated draw function, and returns the structured
         * preview result consumed by ShaderModuleGraphEditor.
         *
         * The draw function is intentionally injected because FlexRenderer does not own
         * OpenSeadragon tile discovery. FlexDrawer or another adapter remains
         * responsible for adapting live source data into the isolated render path.
         *
         * @param {object} options - Preview render options.
         * @param {Function} options.drawPreview - Function that renders the derived preview configuration.
         * @param {object} options.graphConfig - Draft module graph config.
         * @param {string} options.nodeId - Target module node id.
         * @param {string} options.output - Target module output name.
         * @param {string} [options.outputType] - Target module output type.
         * @param {string} [options.shaderLayerId] - Live modular ShaderLayer id.
         * @param {ShaderLayer} [options.shaderLayer] - Live modular ShaderLayer instance.
         * @param {ShaderLayerConfig} [options.shaderConfig] - Modular ShaderLayer config to clone.
         * @param {ShaderLayer|object} [options.owner] - Owner used for graph analysis.
         * @param {number} [options.maxWidth=256] - Maximum preview width.
         * @param {number} [options.maxHeight=160] - Maximum preview height.
         * @returns {Promise<object>} Structured preview result.
         */
        async renderModuleGraphOutputPreview(options = {}) {
            const configResult = this.createModuleGraphOutputPreviewConfig(options);

            if (!configResult.ok) {
                return configResult;
            }

            if (typeof options.drawPreview !== "function") {
                return {
                    ok: false,
                    reason: "preview-draw-function-unavailable",
                    message: "Module output preview requires a drawPreview function.",
                    diagnostics: configResult.diagnostics || []
                };
            }

            const maxWidth = Math.max(1, Math.round(Number(options.maxWidth) || 256));
            const maxHeight = Math.max(1, Math.round(Number(options.maxHeight) || 160));
            const dimensions = typeof this.getRenderDimensions === "function" ?
                this.getRenderDimensions() :
                null;
            const sourceWidth = Math.max(1, Number(options.sourceWidth || (dimensions && dimensions.width) || maxWidth));
            const sourceHeight = Math.max(1, Number(options.sourceHeight || (dimensions && dimensions.height) || maxHeight));
            const scale = Math.min(maxWidth / sourceWidth, maxHeight / sourceHeight);
            const width = Math.max(1, Math.round(sourceWidth * scale));
            const height = Math.max(1, Math.round(sourceHeight * scale));

            try {
                const rendered = await options.drawPreview({
                    configuration: configResult.configuration,
                    shaderOrder: configResult.shaderOrder,
                    width,
                    height,
                    size: {
                        x: width,
                        y: height,
                        width,
                        height
                    },
                    nodeId: configResult.nodeId,
                    output: configResult.output,
                    outputType: configResult.outputType,
                    analysis: configResult.analysis
                });

                let canvas = null;

                if (rendered instanceof HTMLCanvasElement) {
                    canvas = rendered;
                } else if (rendered && rendered.canvas instanceof HTMLCanvasElement) {
                    canvas = rendered.canvas;
                } else if (rendered && rendered.getContext && rendered.nodeName === "CANVAS") {
                    canvas = rendered;
                }

                if (!canvas) {
                    return {
                        ok: false,
                        reason: "preview-render-returned-no-canvas",
                        message: "Module output preview rendering did not return a canvas.",
                        diagnostics: configResult.diagnostics || []
                    };
                }

                return {
                    ok: true,
                    canvas,
                    width: canvas.width || width,
                    height: canvas.height || height,
                    nodeId: configResult.nodeId,
                    output: configResult.output,
                    outputType: configResult.outputType
                };
            } catch (error) {
                return {
                    ok: false,
                    reason: "preview-render-failed",
                    message: error && error.message ? error.message : String(error),
                    diagnostics: configResult.diagnostics || []
                };
            }
        }

        /**
         * Render a module graph output preview using raw standalone renderer inputs.
         *
         * This convenience method is useful for tests and non-OpenSeadragon callers.
         * OpenSeadragon demos should usually provide drawPreview through FlexDrawer or
         * viewer-specific extraction so tile/source state stays adapter-owned.
         *
         * @param {object} options - Preview render options.
         * @param {*} [options.inputs] - Standalone renderer inputs.
         * @param {*} [options.sources] - Alias for inputs.
         * @returns {Promise<object>} Structured preview result.
         */
        async renderModuleGraphOutputPreviewWithInputs(options = {}) {
            const inputs = options.sources !== undefined ? options.sources : options.inputs;

            return this.renderModuleGraphOutputPreview($.extend(true, {}, options, {
                drawPreview: async (request) => {
                    const runtime = $.makeStandaloneFlexRenderer({
                        uniqueId: `${this.uniqueId || "renderer"}_module_preview`,
                        width: request.width,
                        height: request.height,
                        webGLPreferredVersion: this.webglVersion || "2.0",
                        backgroundColor: "#00000000",
                        debug: false,
                        interactive: false,
                        canvasOptions: {
                            stencil: true
                        },
                        sharedContextKey: this.isSharedContext() ? this.getSharedContextKey() : null,
                        sharedContextBusyPolicy: this.isSharedContext() ? this.getSharedContextBusyPolicy() : undefined
                    });

                    try {
                        const context = await runtime.drawWithConfiguration(
                            inputs,
                            request.configuration,
                            undefined,
                            request.size
                        );

                        return context && context.canvas ? context.canvas : runtime.canvas;
                    } finally {
                        if (runtime && typeof runtime.destroy === "function") {
                            runtime.destroy();
                        }
                    }
                }
            }));
        }

        /**
         * Change a layer's shader type and trigger a rebuild.
         * Use this rather than mutating shaderConfig.type directly: it scrubs orphan
         * params from the previous type before the rebuild loop re-instantiates the shader.
         *
         * @param {String} layerId
         * @param {String} newType  must be a registered shader type ($.FlexRenderer.ShaderMediator)
         */
        changeShaderType(layerId, newType) {
            const id = $.FlexRenderer.sanitizeKey(layerId);
            const shader = this._shaders[id] || this._findNestedShaderLayer(id);
            if (!shader) {
                throw new Error(`$.FlexRenderer::changeShaderType: Unknown layer '${layerId}'.`);
            }

            const NewShader = $.FlexRenderer.ShaderLayerRegistry.get(newType);
            if (!NewShader) {
                throw new Error(`$.FlexRenderer::changeShaderType: Unknown shader type '${newType}'.`);
            }

            const config = shader.getConfig();
            if (config.type === newType) {
                return;
            }
            config.type = newType;
            config.error = false;
            this._sanitizeShaderParams(config, NewShader);
            try {
                this.registerProgram(null, this.backend.secondPassProgramKey);
            } catch (e) {
                // The config already carries the new type; the previously linked program keeps
                // rendering until something rebuilds successfully.
                $.console.error(`$.FlexRenderer::changeShaderType: layer '${layerId}' changed to ` +
                    `'${newType}' but the program failed to build; the previous program is kept.`, e);
                this.notifyProgramBuildFailed(this.backend.secondPassProgramKey, e,
                    "change-shader-type");
            }
        }

        /**
         * Drop keys from shaderConfig.params that are not valid for the target shader class.
         * Called on shader-type-change paths only — orphan keys from the previous shader
         * (e.g. heatmap's `color`, `threshold`, `connect`) and incompatible per-source
         * channel values would otherwise cause parseChannel warnings or sample()-time
         * GLSL incompatibilities once the new shader is constructed.
         *
         * @param {ShaderLayerConfig} shaderConfig    config whose .params object will be mutated
         * @param {Function}     NewShaderClass  the target shader class
         * @private
         */
        _sanitizeShaderParams(shaderConfig, NewShaderClass) {
            const params = shaderConfig && shaderConfig.params;
            if (!params || typeof params !== "object") {
                return;
            }

            const controlDefinitions = NewShaderClass.defaultControls || {};
            const controlNames = new Set(Object.keys(controlDefinitions));

            // Custom params (channel-series' channelRenderer, time-series' timeline settings, ...)
            // live in `params` next to the controls and are part of the published schema, so they
            // are as legitimate here as a control name.
            for (const name of Object.keys(NewShaderClass.customParams || {})) {
                controlNames.add(name);
            }

            // `array:` control definitions expand to per-index names (iconmap's `icons` becomes
            // icon0, icon1, ...), and those are the names that appear in `params`. The expansion
            // proper (ShaderLayer._expandControlDefinitions) needs a live instance for its
            // `count(layer)` callback, which does not exist yet on a type-change path -- so
            // reproduce just the naming rule over a bounded index range. Missing an index only
            // costs a dropped param, never a false keep of an orphan from another shader type.
            const ARRAY_NAME_PROBE_LIMIT = 64;
            for (const [baseName, controlConfig] of Object.entries(controlDefinitions)) {
                const arrayConfig = controlConfig && typeof controlConfig === "object" && controlConfig.array;
                if (!arrayConfig) {
                    continue;
                }
                for (let index = 0; index < ARRAY_NAME_PROBE_LIMIT; index++) {
                    let name = `${baseName}${index}`;
                    if (typeof arrayConfig.name === "function") {
                        try {
                            name = arrayConfig.name(index, null, baseName) || name;
                        } catch (e) {
                            // Name callbacks may expect a live layer; the fallback name stands.
                        }
                    }
                    controlNames.add(name);
                }
            }

            let sources = [];
            try {
                sources = NewShaderClass.sources() || [];
            } catch (e) {
                sources = [];
            }

            for (const key of Object.keys(params)) {
                // Keep any use_* key (filters, mode, blend, per-source channel, future additions).
                // Keep keys that match a control on the new shader.
                if (!key.startsWith("use_") && !controlNames.has(key)) {
                    delete params[key];
                    continue;
                }
                // For per-source channel strings, drop if the new source can't accept the length —
                // letting the constructor regenerate a default beats parseChannel greedy-padding.
                const channelMatch = /^use_channel(\d+)$/.exec(key);
                if (!channelMatch) {
                    continue;
                }
                const source = sources[parseInt(channelMatch[1], 10)];
                if (!source || typeof source.acceptsChannelCount !== "function") {
                    continue;
                }
                const value = params[key];
                if (typeof value !== "string") {
                    continue;
                }
                // Strip optional "N:" inline base-channel prefix (e.g. "7:r").
                const inline = /^(\d+):(.*)$/.exec(value);
                const channel = inline ? inline[2] : value;
                if (!source.acceptsChannelCount(channel.length)) {
                    delete params[key];
                }
            }

            if (typeof NewShaderClass.normalizeConfig === "function") {
                NewShaderClass.normalizeConfig(shaderConfig, {});
            }
        }

        /**
         *
         * @param order
         */
        setShaderLayerOrder(order) {
            // An empty array is truthy, so `_shadersOrder = []` used to pin the order to "nothing"
            // forever: getShaderLayerOrder()'s `|| Object.keys(this._shaders)` fallback never ran
            // again, however many layers were registered afterwards, and the second pass compiled
            // an empty stack. "No order" and "the empty order" are the same statement, so
            // normalise here instead of teaching every reader a fallback. deleteShaders() already
            // sets null for exactly this reason.
            if (!order || (Array.isArray(order) && order.length === 0)) {
                this._shadersOrder = null;
                return;
            }
            const sanitized = order.map($.FlexRenderer.sanitizeKey);
            const seen = new Set();
            const deduped = [];
            for (const key of sanitized) {
                if (seen.has(key)) {
                    $.console.warn(`setShaderLayerOrder: duplicate shader key '${key}' ignored (would cause GLSL redefinition).`);
                    continue;
                }
                seen.add(key);
                deduped.push(key);
            }

            // The other way to a blank canvas: an order made entirely of ids that never got
            // registered. forEachShaderLayer() skips unknown ids silently, so the stack comes out
            // empty and nothing says why.
            const registered = Object.keys(this._shaders);
            if (registered.length && !deduped.some(key => this._shaders[key])) {
                $.console.warn(`setShaderLayerOrder: none of the requested ids ` +
                    `(${deduped.join(", ")}) match a registered shader layer ` +
                    `(${registered.join(", ")}); the composed stack will be empty.`);
            }

            this._shadersOrder = deduped;
        }

        /**
         *
         * Retrieve the order
         * @return {*}
         */
        getShaderLayerOrder() {
            return this._shadersOrder || Object.keys(this._shaders);
        }

        forEachShaderLayer(shaderMap = this._shaders, shaderOrder = this.getShaderLayerOrder(), callback, parentShader = null, depth = 0) {
            if (!shaderMap || !shaderOrder || !callback) {
                return;
            }

            for (const shaderId of shaderOrder) {
                const shader = shaderMap[shaderId];
                if (!shader) {
                    continue;
                }

                callback(shader, shaderId, parentShader, depth);

                if (shader.constructor.type() === "group" && shader.shaderLayers && shader.shaderLayerOrder) {
                    this.forEachShaderLayer(shader.shaderLayers, shader.shaderLayerOrder, callback, shader, depth + 1);
                }
            }
        }

        getFlatShaderLayers(shaderMap = this._shaders, shaderOrder = this.getShaderLayerOrder()) {
            const flat = [];

            this.forEachShaderLayer(shaderMap, shaderOrder, shader => {
                flat.push(shader);
            });

            return flat;
        }

        forEachShaderLayerWithContext(
            shaderMap = this._shaders,
            shaderOrder = this.getShaderLayerOrder(),
            callback,
            parentContext = null
        ) {
            if (!shaderMap || !shaderOrder || !callback) {
                return;
            }

            const depth = parentContext ? parentContext.depth + 1 : 0;

            for (let index = 0; index < shaderOrder.length; index++) {
                const shaderId = shaderOrder[index];
                const shaderLayer = shaderMap[shaderId];
                if (!shaderLayer) {
                    continue;
                }

                const shaderConfig = shaderLayer.__shaderConfig || shaderLayer.getConfig();
                const path = parentContext ? parentContext.path.concat([shaderId]) : [shaderId];
                const hasChildren = !!(
                    shaderLayer.constructor.type() === "group" &&
                    shaderLayer.shaderLayers &&
                    shaderLayer.shaderLayerOrder &&
                    shaderLayer.shaderLayerOrder.length
                );

                const htmlContext = {
                    depth: depth,
                    index: index,
                    path: path,
                    pathString: path.join("/"),
                    isGroupChild: !!parentContext,
                    parentShader: parentContext ? parentContext.shaderLayer : null,
                    parentConfig: parentContext ? parentContext.shaderConfig : null,
                    parentShaderId: parentContext ? parentContext.shaderId : null,
                    hasChildren: hasChildren,
                };

                callback(shaderLayer, shaderId, shaderConfig, htmlContext);

                if (hasChildren) {
                    this.forEachShaderLayerWithContext(
                        shaderLayer.shaderLayers,
                        shaderLayer.shaderLayerOrder,
                        callback,
                        {
                            depth: depth,
                            path: path,
                            shaderLayer: shaderLayer,
                            shaderConfig: shaderConfig,
                            shaderId: shaderId,
                        }
                    );
                }
            }
        }

        /**
         * Remove ShaderLayer instantion and its controls.
         * @param {string} id shader id
         *
         * @instance
         * @memberof FlexRenderer
         */
        removeShader(id) {
            id = $.FlexRenderer.sanitizeKey(id);
            const shader = this._shaders[id];
            if (!shader) {
                return;
            }
            shader.destroy();
            delete this._shaders[id];
        }

        /**
         * Recreate an existing shader layer while preserving its bound config object
         * and current order. This is needed when the set of owned controls changes.
         * @param {string} id
         * @param {object} options
         * @param {boolean} [options.rebuildProgram=true]
         * @returns {ShaderLayer|null}
         */
        refreshShaderLayer(id, options = {}) {
            id = $.FlexRenderer.sanitizeKey(id);
            const shader = this._shaders[id];
            if (!shader) {
                return null;
            }

            const config = shader.getConfig();
            const rebuiltShader = this.createShaderLayer(id, config, false);
            const shouldRebuild = options.rebuildProgram !== false;

            if (shouldRebuild) {
                try {
                    this.registerProgram(null, this.backend.secondPassProgramKey);
                } catch (e) {
                    // The shader was rebuilt regardless; report the program failure and let the
                    // previously linked program keep rendering.
                    $.console.error(`$.FlexRenderer::refreshShaderLayer: layer '${id}' was refreshed ` +
                        `but the program failed to build; the previous program is kept.`, e);
                    this.notifyProgramBuildFailed(this.backend.secondPassProgramKey, e,
                        "refresh-shader-layer");
                }
            }

            return rebuiltShader;
        }

        /**
         * Clear all shaders
         */
        deleteShaders() {
            for (let sId in this._shaders) {
                this.removeShader(sId);
            }
            // _shadersOrder is a separate view over the same set; without this,
            // getShaderLayerOrder() returns stale ids whose ShaderLayer instances
            // were just destroyed, and consumers crash on shaderMap[id].getConfig().
            this._shadersOrder = null;
        }

        /**
         * @param {Boolean} enabled if true enable alpha blending, otherwise disable blending
         *
         * @instance
         * @memberof FlexRenderer
         */
        setDataBlendingEnabled(enabled) {
            if (enabled) {
                this.gl.enable(this.gl.BLEND);

                // standard alpha blending
                this.gl.blendFunc(this.gl.ONE, this.gl.ONE_MINUS_SRC_ALPHA);
            } else {
                this.gl.disable(this.gl.BLEND);
            }
        }

        /**
         * Build a stable JSON-safe snapshot of the current visualization state.
         * Includes shader order and full shader configs, including params and cache.
         * Runtime/private fields are filtered out using FlexRenderer.jsonReplacer.
         *
         * @returns {{
         *   order: string[],
         *   shaders: Object<string, ShaderLayerConfig>
         * }}
         */
        getVisualizationSnapshot() {
            const snapshot = {
                order: this.getShaderLayerOrder().slice(),
                shaders: {}
            };

            for (const [shaderId, shader] of Object.entries(this.getAllShaders())) {
                snapshot.shaders[shaderId] = JSON.parse(
                    JSON.stringify(shader.getConfig(), $.FlexRenderer.jsonReplacer)
                );
            }

            return snapshot;
        }

        /**
         * Alias that makes intent explicit when used by application code.
         * @returns {{order: string[], shaders: Object<string, ShaderLayerConfig>}}
         */
        exportVisualization() {
            return this.getVisualizationSnapshot();
        }

        /**
         * Notify observers that visualization state changed.
         * This is the canonical event to listen to.
         *
         * @param {object} payload
         */
        notifyVisualizationChanged(payload = {}) {
            this.raiseEvent('visualization-change', $.extend(true, {
                snapshot: this.getVisualizationSnapshot()
            }, payload));
        }

        /**
         * Notify observers that a program failed to build, from any of the call sites that
         * rebuild the second pass. All of them recover the same way -- the previously linked
         * program is kept -- which leaves the last good frame on screen but silently stale:
         * without this event a host cannot tell a successful rebuild from a refused one except
         * by reading private renderer state.
         *
         * The configuration is NOT discarded, so `snapshot` is the still-live configuration the
         * failed program was built for; a host holding its own authoritative copy can re-apply
         * it, or surface an actionable message.
         *
         * @param {String} key program key that failed to build
         * @param {Error|*} error the caught error
         * @param {String} source identifier of the call site, e.g. "drawer-rebuild"
         */
        notifyProgramBuildFailed(key, error, source) {
            let snapshot = null;
            try {
                snapshot = this.getVisualizationSnapshot();
            } catch (e) {
                // Every caller is already inside a catch block recovering from a failure; a
                // second throw from the notification would replace the original error.
                $.console.warn("$.FlexRenderer: could not snapshot the visualization while " +
                    "reporting a failed program build.", e);
            }

            this.raiseEvent('shader-program-failed', {
                key: key,
                error: error,
                source: source,
                shaderIds: this.getShaderLayerOrder().slice(),
                snapshot: snapshot
            });
        }

        /**
         * Notify observers of a control- or layer-level fallback: a cached value dropped for not
         * fitting its control, an invalid palette, a control that failed to build or init, or a
         * layer hidden for an assembly error (`config.error`). The same details also reach
         * `UIControls.setReporter()`'s reporter.
         *
         * @param {object} details
         * @param {String} details.layerId
         * @param {String|null} details.control control name, null for layer-level reports
         * @param {String} details.code e.g. "palette-invalid", "cache-value-rejected",
         *   "control-build-failed", "control-init-failed", "layer-assembly-failed"
         * @param {String} details.level "warn" | "error"
         * @param {String} details.message
         */
        notifyShaderWarning(details = {}) {
            this.raiseEvent('shader-warning', Object.assign({
                layerId: null,
                control: null,
                code: "unknown",
                level: "warn",
                message: ""
            }, details));
        }

        /**
         * Normalize inspector state to the canonical backend-agnostic shape.
         *
         * Backends must consume this logical state, not an implementation-specific variant.
         * The values are defined in canvas pixel space so WebGL, WebGPU, or CPU implementations
         * can produce the same visual result.
         *
         * @param {Partial<InspectorState>|undefined} state
         * @return {InspectorState}
         */
        static normalizeInspectorState(state = undefined) {
            const defaults = {
                enabled: false,
                mode: "reveal-inside",
                centerPx: { x: 0, y: 0 },
                radiusPx: 96,
                featherPx: 16,
                lensZoom: 2,
                shaderSplitIndex: 0,
            };

            if (!state || typeof state !== "object") {
                return $.extend(true, {}, defaults);
            }

            const normalized = $.extend(true, {}, defaults, state);
            const allowedModes = ["reveal-inside", "reveal-outside", "lens-zoom"];

            if (!allowedModes.includes(normalized.mode)) {
                normalized.mode = defaults.mode;
            }
            normalized.enabled = !!normalized.enabled;
            normalized.radiusPx = Math.max(0, Number(normalized.radiusPx) || 0);
            normalized.featherPx = Math.max(0, Number(normalized.featherPx) || 0);
            normalized.lensZoom = Math.max(1, Number(normalized.lensZoom) || 1);
            normalized.shaderSplitIndex = Math.max(0, Math.floor(Number(normalized.shaderSplitIndex) || 0));

            const center = normalized.centerPx || {};
            normalized.centerPx = {
                x: Number(center.x) || 0,
                y: Number(center.y) || 0,
            };

            return normalized;
        }

        /**
         * Update the canonical inspector state stored by the renderer.
         *
         * This method is the public write API for all backends. It does not perform rendering
         * itself; it stores normalized state, emits `inspector-change`, and optionally triggers
         * a redraw so the active backend can consume the new state during the next second pass.
         *
         * @param {Partial<InspectorState>|undefined} state
         * @param {InspectorStateUpdateOptions} [options={}]
         * @return {InspectorState}
         */
        setInspectorState(state = undefined, options = {}) {
            const previous = this.getInspectorState();
            this._inspectorState = this.constructor.normalizeInspectorState(state);

            if (options.notify !== false) {
                this.raiseEvent('inspector-change', {
                    previous: previous,
                    current: this.getInspectorState(),
                    reason: options.reason || 'set-inspector-state'
                });
            }

            if (options.redraw !== false) {
                this._requestRedraw();
            }

            return this.getInspectorState();
        }

        /**
         * Return a defensive copy of the current canonical inspector state.
         * Backends should read inspector state through this method instead of caching mutable references.
         *
         * @return {InspectorState}
         */
        getInspectorState() {
            return $.extend(true, {}, this._inspectorState || this.constructor.normalizeInspectorState());
        }

        /**
         * Reset the inspector to the normalized disabled state.
         *
         * @param {InspectorStateUpdateOptions} [options={}]
         * @return {InspectorState}
         */
        clearInspectorState(options = {}) {
            return this.setInspectorState(undefined, $.extend(true, {
                reason: 'clear-inspector-state'
            }, options));
        }

        /**
         * Patch-update the renderer-owned interaction state.
         *
         * This method stores normalized state, optionally emits `interaction-change`,
         * and optionally requests a redraw so the active backend can consume the new
         * state during the next second pass.
         *
         * @param {Partial<InteractionStateInput>} state
         * @param {InteractionStateUpdateOptions} [options={}]
         * @return {InteractionState}
         */
        setInteractionState(state, options = {}) {
            const previous = this.getInteractionState();
            const patch = state && typeof state === "object" ? state : {};
            const current = new InteractionState($.extend(true, {}, previous, patch));
            const changed = !InteractionState.equals(previous, current);

            if (changed) {
                this._interactionState = current;
            }

            if (options.notify !== false) {
                this.raiseEvent('interaction-change', {
                    previous: previous,
                    current: this.getInteractionState(),
                    reason: options.reason || 'set-interaction-state',
                    changed: changed
                });
            }

            if (changed && options.redraw !== false) {
                this._requestRedraw();
            }

            return this.getInteractionState();
        }

        /**
         * Return a copy of the current canonical interaction state.
         * Backends should read interaction state through this method instead of caching mutable references.
         *
         * @return {InteractionState}
         */
        getInteractionState() {
            return new InteractionState(this._interactionState);
        }

        /**
         * Reset interaction state to the normalized disabled state.
         *
         * @param {InteractionStateUpdateOptions} [options={}]
         * @return {InteractionState}
         */
        clearInteractionState(options = {}) {
            const previous = this.getInteractionState();
            const current = new InteractionState();
            const changed = !InteractionState.equals(previous, current);

            if (changed) {
                this._interactionState = current;
            }

            if (options.notify !== false) {
                this.raiseEvent('interaction-change', {
                    previous: previous,
                    current: this.getInteractionState(),
                    reason: options.reason || 'clear-interaction-state',
                    changed: changed
                });
            }

            if (changed && options.redraw !== false) {
                this._requestRedraw();
            }

            return this.getInteractionState();
        }

        /**
         * Reuse the current first-pass result and render the second pass into an offscreen target.
         *
         * This is the public contract used by features that need a texture copy of the composed
         * second pass. The renderer delegates the target management details to the active backend.
         *
         * @param {SPRenderPackage[]} renderArray
         * @param {SecondPassTextureOptions} [options={}]
         * @return {Object}
         */
        renderSecondPassToTexture(renderArray, options = {}) {
            if (!this.backend || typeof this.backend.renderSecondPassToTexture !== 'function') {
                throw new Error('Active WebGL implementation does not support second-pass texture targets.');
            }
            return this.backend.renderSecondPassToTexture(renderArray, options);
        }

        /**
         * Invoke the host `redrawCallback`, unless this renderer is destroyed. Every internal redraw
         * request goes through here: shader `invalidate` is handed to control listeners and timers
         * that can fire after teardown, when the host viewer may be gone too.
         */
        _requestRedraw() {
            if (!this._destroyed && typeof this.redrawCallback === "function") {
                this.redrawCallback();
            }
        }

        destroy() {
            if (this._destroyed) {
                return;
            }

            this._destroyed = true;

            try {
                this.htmlReset();
                this.deleteShaders();

                for (let pId in this._programImplementations) {
                    this.deleteProgram(pId);
                }

                if (this._extractionFB) {
                    this.gl.deleteFramebuffer(this._extractionFB);
                    this._extractionFB = null;
                }

                if (this._debugPreviewFB) {
                    this.gl.deleteFramebuffer(this._debugPreviewFB);
                    this._debugPreviewFB = null;
                }

                if (this._debugPreviewColorRB) {
                    this.gl.deleteRenderbuffer(this._debugPreviewColorRB);
                    this._debugPreviewColorRB = null;
                }

                if (this._finalColorTarget && this.backend && typeof this.backend.destroyColorTarget === "function") {
                    this.backend.destroyColorTarget(this._finalColorTarget);
                    this._finalColorTarget = null;
                }

                this.backend.destroy();
                this._programImplementations = {};
            } finally {
                const entry = this._sharedContextEntry;

                if (entry) {
                    entry.renderers.delete(this);
                    entry.refCount = Math.max(0, entry.refCount - 1);

                    if (entry.activeRenderer === this) {
                        entry.activeRenderer = null;
                        entry.busy = false;
                    }

                    if (entry.refCount === 0) {
                        if (entry.canvas && entry.handleContextLost) {
                            entry.canvas.removeEventListener("webglcontextlost", entry.handleContextLost, false);
                        }

                        if (entry.canvas && entry.handleContextRestored) {
                            entry.canvas.removeEventListener("webglcontextrestored", entry.handleContextRestored, false);
                        }

                        const ext = entry.gl.getExtension('WEBGL_lose_context');
                        if (ext) {
                            ext.loseContext();
                        }

                        entry.__currentGLProgram = null;
                        this.constructor._sharedContexts.delete(entry.key);
                    }
                }

                this.__currentGLProgram = null;
                this._sharedContextEntry = null;
                this._sharedContextKey = null;
            }
        }

        static sanitizeKey(key) {
            // idPattern rejects a trailing '_': GLSL names append '_<suffix>' to ids and uids
            // (and group children chain their parent's uid), which would form the reserved '__'.
            // Non-string keys (numeric IDs) pass the pattern and are returned as before.
            if (!$.FlexRenderer.idPattern.test(key)) {
                key = key.replace(/[^0-9a-zA-Z_]/g, '');
                key = key.replace(/_+/g, '_');
                key = key.replace(/^_+/, '');
                key = key.replace(/_+$/, '');

                if (!key) {
                    throw new Error("Invalid key: sanitization removed all parts!");
                }
            }
            return key;
        }

        /**
         * Throw when two distinct keys sanitize to the same key (e.g. 'a' and 'a_'), which would
         * otherwise make one shader silently replace the other.
         * @param {Array<string>} keys
         * @param {string} [context="FlexRenderer"] prefix for the error message
         * @throws {Error} on the first collision found
         */
        static assertUniqueSanitizedKeys(keys, context = "FlexRenderer") {
            const seen = new Map();
            for (const key of keys || []) {
                const sanitized = String($.FlexRenderer.sanitizeKey(key));
                const other = seen.get(sanitized);
                if (other !== undefined && other !== key) {
                    throw new Error(`${context}: shader ids '${other}' and '${key}' both map to '${sanitized}'. Rename one of them.`);
                }
                seen.set(sanitized, key);
            }
        }

        static _buildSelfTestColorData(width, height, rgba) {
            const out = new Uint8Array(width * height * 4);
            for (let i = 0; i < width * height; i++) {
                const offset = i * 4;
                out[offset] = rgba[0];
                out[offset + 1] = rgba[1];
                out[offset + 2] = rgba[2];
                out[offset + 3] = rgba[3];
            }
            return out;
        }

        static _createSelfTestTextureArray(gl, width, height, depth, pixels, internalFormat = null) {
            const texture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, internalFormat || gl.RGBA8, width, height, depth);
            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, width, height, depth, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
            return texture;
        }

        static runSelfTest({
            width = 2,
            height = 2,
            tolerance = 8,
            webGLPreferredVersion = "2.0",
            debug = false,
        } = {}) {
            let renderer = null;
            let colorTexture = null;
            let stencilTexture = null;
            const testedAt = Date.now();
            const expected = [67, 255, 100, 255];

            try {
                // TODO! instantiated test could be later used to run rendering itself, i.e. drawer.supports() consumes the instance
                renderer = new $.FlexRenderer({
                    uniqueId: "selftest_renderer",
                    webGLPreferredVersion,
                    redrawCallback: () => {},
                    refetchCallback: () => {},
                    debug: !!debug,
                    interactive: false,
                    backgroundColor: '#00000000',
                    canvasOptions: {
                        stencil: true
                    }
                });

                const shaderId = 'selftest_layer';
                renderer.createShaderLayer(shaderId, {
                    id: shaderId,
                    name: 'Self test',
                    type: 'identity',
                    visible: 1,
                    tiledImages: [0],
                    params: {},
                    cache: {}
                }, true);
                renderer.setShaderLayerOrder([shaderId]);
                renderer.setDimensions(0, 0, width, height, 1, 1);
                renderer.registerProgram(null, renderer.backend.secondPassProgramKey);

                const gl = renderer.gl;
                const colorPixels = $.FlexRenderer._buildSelfTestColorData(width, height, expected);
                const stencilPixels = $.FlexRenderer._buildSelfTestColorData(width, height, [255, 0, 0, 255]);
                colorTexture = $.FlexRenderer._createSelfTestTextureArray(gl, width, height, 1, colorPixels);
                stencilTexture = $.FlexRenderer._createSelfTestTextureArray(gl, width, height, 1, stencilPixels);

                renderer.__firstPassResult = {
                    texture: colorTexture,
                    stencil: stencilTexture,
                    textureDepth: 1,
                    stencilDepth: 1,
                };

                renderer.renderSecondPass([{
                    zoom: 1,
                    pixelSize: 1,
                    devicePixelScale: [1, 1],
                    opacity: 1,
                    shader: renderer.getShaderLayer(shaderId),
                }]);
                gl.finish();
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);

                const pixels = new Uint8Array(width * height * 4);
                gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

                for (let i = 0; i < width * height; i++) {
                    const offset = i * 4;
                    for (let c = 0; c < 4; c++) {
                        if (Math.abs(pixels[offset + c] - expected[c]) > tolerance) {
                            throw new Error(
                                `Renderer self-test pixel mismatch at index ${i}: expected [${expected.join(', ')}], got [${Array.from(pixels.slice(offset, offset + 4)).join(', ')}].`
                            );
                        }
                    }
                }

                return {
                    ok: true,
                    testedAt,
                    width,
                    height,
                    tolerance,
                    webGLPreferredVersion,
                    webglVersion: renderer.webglVersion,
                };
            } catch (error) {
                return {
                    ok: false,
                    testedAt,
                    width,
                    height,
                    tolerance,
                    webGLPreferredVersion,
                    error: error && error.message ? error.message : String(error),
                };
            } finally {
                if (renderer && renderer.gl) {
                    const gl = renderer.gl;
                    if (colorTexture) {
                        gl.deleteTexture(colorTexture);
                    }
                    if (stencilTexture) {
                        gl.deleteTexture(stencilTexture);
                    }
                }
                if (renderer) {
                    try {
                        renderer.destroy();
                    } catch (e) {
                        $.console.warn('FlexRenderer self-test cleanup failed.', e);
                    }
                }
            }
        }

        static ensureRuntimeSupport(options = {}) {
            const useCache = options.force !== true;
            if (useCache && $.FlexRenderer.__runtimeSupportCache) {
                const cached = $.FlexRenderer.__runtimeSupportCache;
                if (!cached.ok && options.throwOnFailure !== false) {
                    throw new Error(cached.error || 'FlexRenderer runtime support test failed.');
                }
                return cached;
            }

            const result = $.FlexRenderer.runSelfTest(options);
            $.FlexRenderer.__runtimeSupportCache = result;
            if (!result.ok && options.throwOnFailure !== false) {
                throw new Error(result.error || 'FlexRenderer runtime support test failed.');
            }
            return result;
        }

        // Todo below are debug and other utilities hardcoded for WebGL2. In case of other engines support, these methods
        //  must be adjusted or moved to appropriate interfaces

        /**
         * Convenience: copy your RenderOutput {texture, stencil} to desination.
         * Returns { texture: WebGLTexture, stencil: WebGLTexture } in the destination context.
         *
         * @param {OpenSeadragon.FlexRenderer} dst
         * @param {RenderOutput} [renderOutput]  first pass output to copy, defaults to latest internal state
         * @param {Object} [opts]  options
         * @return {RenderOutput}
         */
        copyRenderOutputToContext(
            dst,
            renderOutput = undefined,
            {
                level = 0,
                format = null,
                type = null,
                internalFormatGuess = null,
            } = {}
        ) {
            renderOutput = renderOutput || this.__firstPassResult;
            const out = {};
            if (!renderOutput) {
                dst.__firstPassResult = out;
                return out;
            }

            const sameContext = dst.gl === this.gl;

            if (renderOutput.texture) {
                // Reuse existing dst texture only if we know it's from the same context.
                const prevDstTex =
                    sameContext && dst.__firstPassResult && dst.__firstPassResult.texture ?
                        dst.__firstPassResult.texture : null;

                out.texture = this._copyTexture2DArrayBetweenContexts({
                    srcGL: this.gl,
                    dstGL: dst.gl,
                    srcTex: renderOutput.texture,
                    dstTex: prevDstTex,
                    textureLayerCount: renderOutput.textureDepth,
                    level,
                    format,
                    type,
                    internalFormatGuess,
                });
            }

            if (renderOutput.stencil) {
                const prevDstStencil =
                    sameContext && dst.__firstPassResult && dst.__firstPassResult.stencil ?
                        dst.__firstPassResult.stencil : null;

                out.stencil = this._copyTexture2DArrayBetweenContexts({
                    srcGL: this.gl,
                    dstGL: dst.gl,
                    srcTex: renderOutput.stencil,
                    dstTex: prevDstStencil,
                    textureLayerCount: renderOutput.stencilDepth,
                    level,
                    format,
                    type,
                    internalFormatGuess,
                });
            }

            out.textureDepth = renderOutput.textureDepth || 0;
            out.stencilDepth = renderOutput.stencilDepth || 0;
            dst.__firstPassResult = out;
            return out;
        }

        /**
         * Copy a TEXTURE_2D_ARRAY from one WebGL2 context to another.
         *
         * - If srcGL === dstGL: GPU-only copy via framebuffer + copyTexSubImage3D.
         * - If srcGL !== dstGL: readPixels -> texSubImage3D CPU round-trip.
         *
         * Creates the destination texture if not provided.
         *
         * @param {Object} opts
         * @param {WebGL2RenderingContext} opts.srcGL
         * @param {WebGL2RenderingContext} opts.dstGL
         * @param {WebGLTexture} opts.srcTex           - source TEXTURE_2D_ARRAY
         * @param {WebGLTexture?} [opts.dstTex]        - destination TEXTURE_2D_ARRAY (created if omitted)
         * @param {number} opts.textureLayerCount      - number of array layers
         * @param {number} [opts.level=0]              - mip level to copy
         * @param {number} [opts.width]                - texture width; falls back to canvas/drawingBuffer if omitted
         * @param {number} [opts.height]               - texture height; falls back to canvas/drawingBuffer if omitted
         * @param {GLenum} [opts.format=srcGL.RGBA]    - pixel format for read/upload
         * @param {GLenum} [opts.type=srcGL.UNSIGNED_BYTE]  - pixel type for read/upload
         * @param {GLenum} [opts.internalFormatGuess]  - sized internal format for dst allocation
         * @returns {WebGLTexture} dstTex
         */
        _copyTexture2DArrayBetweenContexts({
                                               srcGL,
                                               dstGL,
                                               srcTex,
                                               dstTex = null,
                                               textureLayerCount,
                                               level = 0,
                                               width = null,
                                               height = null,
                                               format = null,
                                               type = null,
                                               internalFormatGuess = null,
                                           }) {
            // Feature-detect WebGL2 instead of relying on instanceof
            const isGL2 = srcGL && typeof srcGL.texStorage3D === "function";
            const isDstGL2 = dstGL && typeof dstGL.texStorage3D === "function";
            if (!isGL2 || !isDstGL2) {
                throw new Error("WebGL2 contexts required (texture arrays + tex(Sub)Image3D).");
            }

            const sameContext = srcGL === dstGL;

            // ---------- Determine texture dimensions ----------
            srcGL.bindTexture(srcGL.TEXTURE_2D_ARRAY, srcTex);

            if (format === null) {
                format = srcGL.RGBA;
            }
            if (type === null) {
                type = srcGL.UNSIGNED_BYTE;
            }

            // Use provided width/height, or fall back to drawingBuffer/canvas
            if (!width || !height) {
                // try drawingBufferSize first (more correct for FBOs)
                const dimensions = this.getRenderDimensions();
                const canvas = this.getWebGLCanvas();

                width =
                    width ||
                    dimensions.width ||
                    srcGL.drawingBufferWidth ||
                    (canvas && canvas.width) ||
                    0;
                height =
                    height ||
                    dimensions.height ||
                    srcGL.drawingBufferHeight ||
                    (canvas && canvas.height) ||
                    0;
            }

            const depth = textureLayerCount | 0;

            if (!width || !height || !depth) {
                throw new Error(
                    "Source texture has no width/height/layers (missing width/height/textureLayerCount)."
                );
            }

            // ---------- Create + allocate destination texture if needed ----------
            if (!dstTex) {
                dstTex = dstGL.createTexture();
            }
            dstGL.bindTexture(dstGL.TEXTURE_2D_ARRAY, dstTex);

            if (!internalFormatGuess) {
                if (type === srcGL.FLOAT) {
                    internalFormatGuess = dstGL.RGBA32F; // requires appropriate extensions
                } else {
                    internalFormatGuess = dstGL.RGBA8;
                }
            }

            dstGL.texParameteri(dstGL.TEXTURE_2D_ARRAY, dstGL.TEXTURE_MIN_FILTER, dstGL.NEAREST);
            dstGL.texParameteri(dstGL.TEXTURE_2D_ARRAY, dstGL.TEXTURE_MAG_FILTER, dstGL.NEAREST);
            dstGL.texParameteri(dstGL.TEXTURE_2D_ARRAY, dstGL.TEXTURE_WRAP_S, dstGL.CLAMP_TO_EDGE);
            dstGL.texParameteri(dstGL.TEXTURE_2D_ARRAY, dstGL.TEXTURE_WRAP_T, dstGL.CLAMP_TO_EDGE);

            dstGL.texStorage3D(
                dstGL.TEXTURE_2D_ARRAY,
                1, // levels
                internalFormatGuess,
                width,
                height,
                depth
            );

            // ---------- Copy per-layer ----------
            const fb = srcGL.createFramebuffer();
            srcGL.bindFramebuffer(srcGL.FRAMEBUFFER, fb);

            if (sameContext) {
                // GPU-only path
                for (let z = 0; z < depth; z++) {
                    srcGL.framebufferTextureLayer(
                        srcGL.FRAMEBUFFER,
                        srcGL.COLOR_ATTACHMENT0,
                        srcTex,
                        level,
                        z
                    );
                    const status = srcGL.checkFramebufferStatus(srcGL.FRAMEBUFFER);
                    if (status !== srcGL.FRAMEBUFFER_COMPLETE) {
                        srcGL.bindFramebuffer(srcGL.FRAMEBUFFER, null);
                        srcGL.deleteFramebuffer(fb);
                        throw new Error(
                            `Framebuffer incomplete for source layer ${z}: 0x${status.toString(16)}`
                        );
                    }

                    srcGL.copyTexSubImage3D(
                        srcGL.TEXTURE_2D_ARRAY,
                        level,
                        0, 0, z,    // dst x,y,z
                        0, 0,       // src x,y
                        width,
                        height
                    );
                }
            } else {
                // Cross-context path: CPU readPixels -> texSubImage3D
                const bytesPerChannel = type === srcGL.FLOAT ? 4 : 1;
                const layerByteLen = width * height * 4 * bytesPerChannel;
                const layerBuf =
                    type === srcGL.FLOAT ?
                        new Float32Array(layerByteLen / 4) : new Uint8Array(layerByteLen);

                for (let z = 0; z < depth; z++) {
                    srcGL.framebufferTextureLayer(
                        srcGL.FRAMEBUFFER,
                        srcGL.COLOR_ATTACHMENT0,
                        srcTex,
                        level,
                        z
                    );
                    const status = srcGL.checkFramebufferStatus(srcGL.FRAMEBUFFER);
                    if (status !== srcGL.FRAMEBUFFER_COMPLETE) {
                        srcGL.bindFramebuffer(srcGL.FRAMEBUFFER, null);
                        srcGL.deleteFramebuffer(fb);
                        throw new Error(
                            `Framebuffer incomplete for source layer ${z}: 0x${status.toString(16)}`
                        );
                    }

                    srcGL.readPixels(0, 0, width, height, format, type, layerBuf);
                    dstGL.texSubImage3D(
                        dstGL.TEXTURE_2D_ARRAY,
                        level,
                        0, 0, z,
                        width,
                        height,
                        1,
                        format,
                        type,
                        layerBuf
                    );
                }
            }

            srcGL.bindFramebuffer(srcGL.FRAMEBUFFER, null);
            srcGL.deleteFramebuffer(fb);

            return dstTex;
        }

        _showOffscreenMatrix(renderOutput, {
            scale = 1,
            pad = 8,
            drawLabels = true,
            background = '#111',
            maxCellSize = 160
        } = {}) {
            const colorLayers = renderOutput.textureDepth || 0;
            const stencilLayers = renderOutput.stencilDepth || 0;

            const packLayout = (this.__flexPackInfo && this.__flexPackInfo.layout) || {};
            const baseLayer = Array.isArray(packLayout.baseLayer) ? packLayout.baseLayer : [];
            const packCount = Array.isArray(packLayout.packCount) ? packLayout.packCount : [];

            const tiCount = Math.max(stencilLayers, baseLayer.length);
            const rawRows = Math.max(colorLayers, stencilLayers);
            const mappedRows = tiCount;

            const dimensions = this.getRenderDimensions();
            const width = Math.max(1, Math.floor(dimensions.width));
            const height = Math.max(1, Math.floor(dimensions.height));
            const scaledCellW = Math.max(1, Math.floor(width * scale));
            const scaledCellH = Math.max(1, Math.floor(height * scale));
            const cellScale = Math.min(1, maxCellSize / Math.max(scaledCellW, scaledCellH));
            const cellW = Math.max(1, Math.floor(scaledCellW * cellScale));
            const cellH = Math.max(1, Math.floor(scaledCellH * cellScale));

            const sectionGap = 28;
            const headerH = drawLabels ? 18 : 0;

            // 2 columns for raw section, 2 columns for TI-mapped section
            const cols = 4;
            const totalW = pad + cols * (cellW + pad);
            const totalH =
                pad +
                headerH +
                rawRows * (cellH + pad) +
                sectionGap +
                headerH +
                mappedRows * (cellH + pad);

            const dbg = this._openDebugWindowFromUserGesture(
                totalW,
                totalH,
                'Offscreen Layers (Raw + TiledImage Mapping)'
            );
            if (!dbg) {
                console.warn('Could not open debug window');
                return;
            }

            const gl = this.gl;
            const isGL2 = (gl instanceof WebGL2RenderingContext) || this.webGLVersion === "2.0";

            const ctx = dbg.__debugCtx;
            if (!this._debugStage) {
                this._debugStage = document.createElement('canvas');
            }
            const stage = this._debugStage;
            stage.width = cellW;
            stage.height = cellH;
            const stageCtx = stage.getContext('2d', { willReadFrequently: true });

            const outputCanvas = ctx.canvas;
            if (outputCanvas.width !== totalW || outputCanvas.height !== totalH) {
                outputCanvas.width = totalW;
                outputCanvas.height = totalH;
            }
            ctx.clearRect(0, 0, totalW, totalH);
            ctx.fillStyle = background;
            ctx.fillRect(0, 0, totalW, totalH);
            ctx.imageSmoothingEnabled = false;

            let pixels = this._readbackBuffer;
            if (!pixels || pixels.length !== cellW * cellH * 4) {
                pixels = this._readbackBuffer = new Uint8ClampedArray(cellW * cellH * 4);
            }

            if (!this._imageData || this._imageData.width !== cellW || this._imageData.height !== cellH) {
                this._imageData = new ImageData(cellW, cellH);
            }
            const imageData = this._imageData;

            // Ensure we have a framebuffer to attach sources to
            if (!this._extractionFB) {
                this._extractionFB = gl.createFramebuffer();
            }
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this._extractionFB);

            if (!this._debugPreviewFB) {
                this._debugPreviewFB = gl.createFramebuffer();
            }
            if (!this._debugPreviewColorRB) {
                this._debugPreviewColorRB = gl.createRenderbuffer();
            }

            gl.bindRenderbuffer(gl.RENDERBUFFER, this._debugPreviewColorRB);
            if (this._debugPreviewSizeW !== cellW || this._debugPreviewSizeH !== cellH) {
                gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, cellW, cellH);
                this._debugPreviewSizeW = cellW;
                this._debugPreviewSizeH = cellH;
            }
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this._debugPreviewFB);
            gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this._debugPreviewColorRB);
            gl.bindRenderbuffer(gl.RENDERBUFFER, null);

            // Small helpers to attach a layer/texture
            const attachLayer = (texArray, layerIndex) => {
                // WebGL2 texture array
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this._extractionFB);
                gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texArray, 0, layerIndex);
            };

            const drawEmptyCell = (x, y, text = '—') => {
                ctx.fillStyle = '#000';
                ctx.fillRect(x, y, cellW, cellH);
                ctx.strokeStyle = '#333';
                ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);

                ctx.fillStyle = '#666';
                ctx.font = '12px system-ui';
                ctx.textBaseline = 'middle';
                ctx.textAlign = 'center';
                ctx.fillText(text, x + cellW / 2, y + cellH / 2);
                ctx.textAlign = 'start';
            };

            const drawLayerCell = (texArray, layerIndex, x, y, kind) => {
                if (!isGL2 || !texArray || layerIndex < 0) {
                    drawEmptyCell(x, y, 'n/a');
                    return;
                }

                attachLayer(texArray, layerIndex);

                if (gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
                    console.error(`Framebuffer incomplete for ${kind} layer`, layerIndex);
                    drawEmptyCell(x, y, 'fb err');
                    return;
                }

                gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this._debugPreviewFB);
                if (gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
                    console.error(`Preview framebuffer incomplete for ${kind} layer`, layerIndex);
                    drawEmptyCell(x, y, 'fb err');
                    return;
                }

                gl.blitFramebuffer(
                    0, 0, width, height,
                    0, 0, cellW, cellH,
                    gl.COLOR_BUFFER_BIT,
                    gl.NEAREST
                );

                gl.bindFramebuffer(gl.FRAMEBUFFER, this._debugPreviewFB);
                gl.readPixels(0, 0, cellW, cellH, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
                imageData.data.set(pixels);
                stageCtx.putImageData(imageData, 0, 0);
                ctx.drawImage(stage, x, y, cellW, cellH);
            };

            const rawHeaderY = pad;
            const rawY0 = rawHeaderY + headerH;
            const mappedHeaderY = rawY0 + rawRows * (cellH + pad) + sectionGap;
            const mappedY0 = mappedHeaderY + headerH;

            const xRawTex = pad;
            const xRawStencil = pad + (cellW + pad);
            const xTiColor = pad + 2 * (cellW + pad);
            const xTiStencil = pad + 3 * (cellW + pad);

            if (drawLabels) {
                ctx.fillStyle = '#ddd';
                ctx.font = '12px system-ui';
                ctx.textBaseline = 'top';

                ctx.fillText('Raw texture layers', xRawTex, rawHeaderY);
                ctx.fillText('Raw stencil layers', xRawStencil, rawHeaderY);
                ctx.fillText('TI mapped color', xTiColor, mappedHeaderY);
                ctx.fillText('TI stencil', xTiStencil, mappedHeaderY);
            }

            // --- RAW PHYSICAL LAYERS ---
            for (let i = 0; i < rawRows; i++) {
                const y = rawY0 + i * (cellH + pad);

                if (i < colorLayers) {
                    drawLayerCell(renderOutput.texture, i, xRawTex, y, 'raw-texture');
                } else {
                    drawEmptyCell(xRawTex, y);
                }

                if (i < stencilLayers) {
                    drawLayerCell(renderOutput.stencil, i, xRawStencil, y, 'raw-stencil');
                } else {
                    drawEmptyCell(xRawStencil, y);
                }

                if (drawLabels) {
                    ctx.fillStyle = '#aaa';
                    ctx.font = '12px system-ui';
                    ctx.textBaseline = 'top';
                    ctx.fillText(`#${i}`, xRawTex, y - 14);
                }
            }

            // --- LOGICAL TILED-IMAGE MAPPING ---
            for (let ti = 0; ti < mappedRows; ti++) {
                const y = mappedY0 + ti * (cellH + pad);

                const mappedColorLayer =
                    typeof baseLayer[ti] === 'number' ? baseLayer[ti] : ti;
                const mappedPackCount =
                    typeof packCount[ti] === 'number' ? packCount[ti] : 1;

                if (mappedColorLayer >= 0 && mappedColorLayer < colorLayers) {
                    drawLayerCell(renderOutput.texture, mappedColorLayer, xTiColor, y, 'ti-color');
                } else {
                    drawEmptyCell(xTiColor, y, 'unmapped');
                }

                if (ti < stencilLayers) {
                    drawLayerCell(renderOutput.stencil, ti, xTiStencil, y, 'ti-stencil');
                } else {
                    drawEmptyCell(xTiStencil, y, '—');
                }

                if (drawLabels) {
                    ctx.fillStyle = '#aaa';
                    ctx.font = '12px system-ui';
                    ctx.textBaseline = 'top';
                    const label =
                        `TI #${ti} → tex L${mappedColorLayer}` +
                        (mappedPackCount > 1 ? ` (${mappedPackCount} packs)` : '');
                    ctx.fillText(label, xTiColor, y - 14);
                }
            }

            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }

        _openDebugWindowFromUserGesture(width, height, title = 'Debug Output') {
            const debug = this.__debugWindow;
            if (debug && !debug.closed) {
                return this.__debugWindow;
            }

            const features = `width=${width},height=${height}`;
            let w = window.open('', 'osd-debug-grid', features);
            if (!w) {
                // Popup blocked even within gesture (some environments)
                // Create a visible fallback button that opens it on another gesture.
                const fallback = document.createElement('button');
                fallback.textContent = 'Open debug window';
                fallback.style.cssText = 'position:fixed;top: 50;left:50;inset:auto 12px 12px auto;z-index:99999';
                fallback.onclick = () => {
                    const w2 = window.open('', 'osd-debug-grid', features);
                    if (w2) {
                        this._initDebugWindow(w2, title, width, height);
                        fallback.remove();
                    } else {
                        // If it still fails, there’s nothing we can do without the user changing settings
                        alert('Please allow pop-ups for this site and click the button again.');
                    }
                };
                document.body.appendChild(fallback);
                return null;
            }

            this._initDebugWindow(w, title, width, height);
            this.__debugWindow = w;
            return w;
        }

        _initDebugWindow(w, title, width, height) {
            if (w.__debugCtx) {
                return;
            }

            w.document.title = title;
            const style = w.document.createElement('style');
            style.textContent = `
    html,body{margin:0;background:#111;color:#ddd;font:12px/1.4 system-ui}
    .head{position:fixed;inset:0 0 auto 0;background:#222;padding:6px 10px}
    canvas{display:block;margin-top:28px}
  `;
            w.document.head.appendChild(style);

            const head = w.document.createElement('div');
            head.className = 'head';
            head.textContent = title;
            w.document.body.appendChild(head);

            const cnv = w.document.createElement('canvas');
            cnv.width = width;
            cnv.height = height;
            w.document.body.appendChild(cnv);
            w.__debugCtx = cnv.getContext('2d');
        }
    }

    // STATIC PROPERTIES
    /**
     * ID pattern allowed for FlexRenderer. ID's are used in GLSL to distinguish uniquely between individual ShaderLayer's generated code parts.
     * No leading or trailing '_' and no '__': generated names append '_<suffix>' to IDs, and GLSL reserves '__'.
     * @property
     * @type {RegExp}
     * @memberof FlexRenderer
     */
    FlexRenderer.idPattern = /^(?!_)(?!.*__)(?!.*_$)[0-9a-zA-Z_]*$/;

    FlexRenderer.__runtimeSupportCache = null;

    FlexRenderer._sharedContexts = new Map();
    FlexRenderer._rendererInstanceIdSeed = 0;

    FlexRenderer.SUPPORTED_BLEND_MODES = [
        'mask',
        'soft-mask',
        'source-over',
        'source-in',
        'source-out',
        'source-atop',
        'destination-over',
        'destination-in',
        'destination-out',
        'destination-atop',
        'lighten',
        'darken',
        'copy',
        'xor',
        'multiply',
        'screen',
        'overlay',
        'color-dodge',
        'color-burn',
        'hard-light',
        'soft-light',
        'difference',
        'exclusion',
        'hue',
        'saturation',
        'color',
        'luminosity',
    ];

    FlexRenderer.jsonReplacer = function (key, value) {
        return key.startsWith("_") || ["eventSource"].includes(key) ? undefined : value;
    };

    /**
     * Generic computational program interface
     * @type {{new(*): $.FlexRenderer.Program, context: *, _requiresLoad: boolean, prototype: Program}}
     */
     class Program {
        constructor(context) {
            this.context = context;
            this._requiresLoad = true;
        }

        /**
         *
         * @param shaderMap
         * @param shaderKeys
         */
        build(shaderMap, shaderKeys) {
            throw new Error("$.FlexRenderer.Program::build: Not implemented!");
        }

        /**
         * Retrieve program error message
         * @return {string|undefined} error message of the current state or undefined if OK
         */
        getValidateErrorMessage() {
            return undefined;
        }

        /**
         * Set whether the program requires load.
         * @type {boolean}
         */
        set requiresLoad(value) {
            if (this._requiresLoad !== value) {
                this._requiresLoad = value;

                // Consider this event..
                // if (value) {
                //     this.context.raiseEvent('program-requires-load', {
                //         program: this,
                //         requiresLoad: value
                //     });
                // }
            }
        }

        /**
         * Whether the program requires load.
         * @return {boolean}
         */
        get requiresLoad() {
            return this._requiresLoad;
        }

        /**
         * Create program.
         * @param width
         * @param height
         */
        created(width, height) {}

        /**
         * Load program. Arbitrary arguments.
         * Called ONCE per shader lifetime. Should not be called twice
         * unless requested by requireLoad() -- you should not set values
         * that are lost when webgl program is changed.
         */
        load() {}

        /**
         * Use program. Arbitrary arguments.
         */
        use() {}

        /**
         * Unload program. No arguments.
         */
        unload() {}

        /**
         * Destroy program. No arguments.
         */
        destroy() {}
    }

    FlexRenderer.InteractionState = InteractionState;
    FlexRenderer.Program = Program;

    $.FlexRenderer = FlexRenderer;

    /**
     * Whether the value is a plain object.
     *
     * A pain object is an object created by an object literal,
     * `new Object()`, `Object.create(null)` or `JSON.parse`.
     *
     * @param {*} value
     * @returns {boolean}
     */
    function isPlainObject(value) {
        if (typeof value !== "object" || value === null) {
            return false;
        }

        const proto = Object.getPrototypeOf(value);

        return proto === null || Object.getPrototypeOf(proto) === null;
    }

    $.FlexRenderer.isPlainObject = isPlainObject;

    /**
     * Whether a set of diagnostics contains error diagnostics.
     *
     * Iterates the iterable once.
     *
     * @param {Iterable<Diagnostic>} diagnostics - Iterable of diagnostics.
     * @returns {boolean}
     */
    function hasErrorDiagnostics(diagnostics) {
        for (const diagnostic of diagnostics) {
            if (diagnostic.severity === "error") {
                return true;
            }
        }

        return false;
    }

    $.FlexRenderer.hasErrorDiagnostics = hasErrorDiagnostics;

    /**
     * Log a set of diagnostics using the OpenSeadragon console.
     *
     * Logs are of the format `[source] prefix - code - message`.
     *
     * Iterates the iterable once.
     *
     * @param {Iterable<Diagnostic>} diagnostics - Iterable of diagnostics to log.
     * @param {string} [source] - Optional log source.
     * @param {string} [prefix] - Optional message prefix.
     * @returns {void}
     */
    function logDiagnostics(diagnostics, source = undefined, prefix = undefined) {
        for (const diagnostic of diagnostics) {
            const head = [
                typeof source === "string" && source.length > 0 ? `[${source}]` : "",
                typeof prefix === "string" && prefix.length > 0 ? prefix : ""
            ].filter(Boolean).join(" ");

            const message = diagnostic.message;

            const log = [
                head,
                diagnostic.code,
                typeof message === "string" && message.length > 0 ? message : ""
            ].filter(Boolean).join(" - ");

            switch (diagnostic.severity) {
                case "info": {
                    $.console.info("%s", log, diagnostic);
                    break;
                }

                case "warning": {
                    $.console.warn("%s", log, diagnostic);
                    break;
                }

                case "error": {
                    $.console.error("%s", log, diagnostic);
                    break;
                }

                default: {
                    $.console.log("%s", log, diagnostic);
                    break;
                }
            }
        }
    }

    $.FlexRenderer.logDiagnostics = logDiagnostics;

    /**
     * Clone a JSON-compatible value.
     *
     * @param {*} value - Value to clone.
     * @returns {*} Cloned value.
     */
    $.FlexRenderer.cloneJsonValue = function cloneJsonValue(value) {
        if (value === undefined || value === null) {
            return value;
        }

        if (Array.isArray(value)) {
            return value.map(cloneJsonValue);
        }

        if (typeof value === "object") {
            return $.extend(true, {}, value);
        }

        return value;
    };

})(OpenSeadragon);
