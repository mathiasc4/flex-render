(function($) {

    // region PARAMETER TYPEDEFS
    /**
     * @typedef {object} BooleanParamSchema
     * @property {string} [title] - Optional title for this parameter.
     * @property {string} [description] - Optional human-readable description for this parameter.
     * @property {"boolean"} type - Value type of this parameter.
     * @property {boolean} [default] - Optional default value for this parameter. Must be valid against the schema.
     */

    /**
     * @typedef {object} IntegerParamSchema
     * @property {string} [title] - Optional title for this parameter.
     * @property {string} [description] - Optional human-readable description for this parameter.
     * @property {"integer"} type - Value type of this parameter.
     * @property {number} [minimum] - Optional minimum value for this parameter. Must be an integer.
     * @property {number} [maximum] - Optional maximum value for this parameter. Must be an integer.
     * @property {number} [default] - Optional default value for this parameter. Must be an integer. Must be valid against the schema.
     */

    /**
     * @typedef {object} NumericParamSchema
     * @property {string} [title] - Optional title for this parameter.
     * @property {string} [description] - Optional human-readable description for this parameter.
     * @property {"number"} type - Value type of this parameter.
     * @property {number} [minimum] - Optional minimum value for this parameter.
     * @property {number} [maximum] - Optional maximum value for this parameter.
     * @property {number} [default] - Optional default value for this parameter. Must be valid against the schema.
     */

    /**
     * @typedef {object} StringParamSchema
     * @property {string} [title] - Optional title for this parameter.
     * @property {string} [description] - Optional human-readable description for this parameter.
     * @property {"string"} type - Value type of this parameter.
     * @property {number} [minLength] - Optional minimum string length for this parameter. Must be a non-negative integer.
     * @property {number} [maxLength] - Optional maximum string length for this parameter. Must be a non-negative integer.
     * @property {string} [default] - Optional default value for this parameter. Must be valid against the schema.
     */

    /**
     * @typedef {object} ArrayParamSchema
     * @property {string} [title] - Optional title for this parameter.
     * @property {string} [description] - Optional human-readable description for this parameter.
     * @property {"array"} type - Value type of this parameter.
     * @property {ParamSchema} itemSchema - Schema for the array items for this parameter.
     * @property {number} [minItemCount] - Optional minimum array item count for this parameter. Must be a non-negative integer.
     * @property {number} [maxItemCount] - Optional maximum array item count for this parameter. Must be a non-negative integer.
     * @property {Array<*>} [default] - Optional default value for this parameter. Must be valid against the schema.
     */

    /**
     * @typedef {BooleanParamSchema | IntegerParamSchema | NumericParamSchema | StringParamSchema | ArrayParamSchema} ParamSchema
     */

    /**
     * @typedef {Map<string, ParamSchema>} ParamSchemas
     */

    /**
     * @typedef {boolean | number | string | Array<Param>} Param
     */

    /**
     * @typedef {Object<string, Param>} Params
     */
    // endregion

    // region CONTROL TYPEDEFS
    /**
     * @typedef {object} ControlDefinition
     */

    /**
     * @typedef {Map<string, ControlDefinition | boolean>} ControlDefinitions
     */
    // endregion

    // region SOURCE TYPEDEFS
    /**
     * Source slot declared by a ShaderNode.
     *
     * @typedef {object} SourceSlot
     * @property {Set<number>} sampledChannels - Zero-based channel indexes sampled from the source.
     */

    /**
     * @typedef {Map<number, SourceSlot>} SourceSlots
     */
    // endregion

    // region PORT TYPEDEFS
    /**
     * Value type supported by the ShaderNode graph validator.
     *
     * @typedef {"bool" | "int" | "float" | "vec2" | "vec3" | "vec4"} PortValueType
     */

    /**
     * Port declared by a ShaderNode.
     *
     * @typedef {object} Port
     * @property {PortValueType} type - Value type carried by the port.
     * @property {string} [description] - Optional human-readable port description.
     */

    /**
     * @typedef {Map<string, Port>} Ports
     */

    /**
     * Parsed node output reference.
     *
     * @typedef {object} PortRef
     * @property {string} nodeId - Referenced node ID.
     * @property {string} portName - Referenced port ID.
     */

    /**
     * @typedef {Map<string, PortRef>} PortRefs
     */

    /**
     * One value type a documented port can carry.
     *
     * @typedef {object} PortValueTypeDoc
     * @property {PortValueType} type - Value type carried by the port when `conditions` hold.
     * @property {string} [description] - Optional human-readable note specific to this type.
     * @property {Array<string>} [conditions] - Optional human-readable conditions on params (ANDed), e.g. `"channelIndexes.length === 1"`. Omit when the type is unconditional.
     */

    /**
     * @typedef {object} PortDoc
     * @property {Array<PortValueTypeDoc>} types - Possible value types carried by the port.
     * @property {string} [description] - Optional human-readable port description.
     */

    /**
     * One port layout (shape) of a node; a node can document several alternative shapes.
     *
     * @typedef {object} PortsDoc
     * @property {Map<string, PortDoc>} shape - Ports present in this shape, keyed by port name.
     * @property {Array<string>} [conditions] - Optional human-readable conditions on params (ANDed) under which this shape applies, e.g. `"mode === 0"`. Omit when the shape is unconditional.
     */

    /**
     * Documentation-only port docs declared by static `inputDocs()` and `outputDocs()`.
     *
     * Each item is an alternative port shape; exactly one applies to a node instance.
     * Conditions are display strings, never evaluated: the authoritative ports are still
     * resolved by `resolveInputPorts()` / `resolveOutputPorts()`.
     *
     * This descriptor is used by ShaderConfigurator for generated documentation,
     * schema metadata, and node palettes.
     *
     * @typedef {Array<PortsDoc>} PortsDocs
     */
    // endregion

    /**
     * A single typed compiled value.
     *
     * @typedef {object} CompiledOutput
     * @property {PortValueType} type - Compiled value type.
     * @property {string} expression - Expression (GLSL) which resolves to the value.
     */

    /**
     * @typedef {Map<string, CompiledOutput>} CompiledOutputs
     */

    /**
     * Result returned by ShaderNode#compile.
     *
     * @typedef {object} ShaderNodeCompileResult
     * @property {Array<string>} definitions
     * @property {Array<string>} statements - Statements (GLSL) emitted into the generated function body.
     * @property {Map<string, CompiledOutput>} outputs - Compiled outputs keyed by output port name.
     */

    /**
     * @typedef {object} NodeAnalysisResult
     * @property {typeof ShaderNode} NodeClass
     * @property {Params} params - Validated params with schema defaults applied.
     * @property {ControlDefinitions} controlDefinitions
     * @property {Map<string, *>} controlConfigs - Per-instance control configs from the node's `controls`, keyed by node-local control name.
     * @property {SourceSlots} sourceSlots
     * @property {Ports} inputPorts
     * @property {PortRefs} inputRefs
     * @property {Ports} outputPorts
     */

    /**
     * Shader node graph analysis result.
     *
     * @typedef {object} ShaderNodeGraphAnalysisResult
     * @property {Map<string, NodeAnalysisResult | null>} [nodes] - Node analysis results keyed by node ID.
     * @property {Array<string>} order - Best-effort topological order for reachable nodes.
     * @property {PortRef} graphOutputRef - Parsed graph output reference, when valid.
     * @property {ControlDefinitions} controlDefinitions - Flattened control config schemas collected from reachable nodes.
     * @property {SourceSlots} sourceSlots - Merged source requirements collected from reachable nodes.
     */

    /**
     * Compiled graph output.
     *
     * @typedef {object} ShaderNodeGraphCompileResult
     * @property {Array<string>} definitions - GLSL definitions emitted outside the generated graph function.
     * @property {Array<string>} statements
     * @property {CompiledOutput} output - Statements and final return statement emitted into the generated graph function.
     */

    const DiagnosticBag = $.FlexRenderer.DiagnosticBag;

    const logDiagnostics = $.FlexRenderer.logDiagnostics;

    const isPlainObject = $.isPlainObject;

    /**
     * @private
     * @param {SourceSlot | undefined} current
     * @param {SourceSlot} incoming
     * @returns {SourceSlot}
     */
    function mergeSourceSlots(current, incoming) {
        const sampledChannels = new Set(incoming.sampledChannels);

        if (current !== undefined) {
            for (const channel of current.sampledChannels) {
                sampledChannels.add(channel);
            }
        }

        return {
            sampledChannels: sampledChannels,
        };
    }

    const VALID_PARAM_TYPES = new Set([
        "boolean",
        "integer",
        "number",
        "string",
        "array",
    ]);

    /**
     * Keys recognised by `_validateParamSchema` for each param type.
     *
     * @private
     * @type {Readonly<Object<string, Array<string>>>}
     */
    const _PARAM_SCHEMA_KEYS = Object.freeze({
        boolean: ["title", "description", "type", "default"],
        integer: ["title", "description", "type", "default", "minimum", "maximum"],
        number: ["title", "description", "type", "default", "minimum", "maximum"],
        string: ["title", "description", "type", "default", "minLength", "maxLength"],
        array: ["title", "description", "type", "default", "itemSchema", "minItemCount", "maxItemCount"],
    });

    // const VALID_PORT_TYPES = new Set([
    //     "bool",
    //     "int",
    //     "float",
    //     "vec2",
    //     "vec3",
    //     "vec4"
    // ]);

    /**
     * Cache for `defaultParams()`.
     *
     * @private
     * @type {WeakMap<typeof ShaderNode, Params>}
     */
    const _defaultParamsCache = new WeakMap();

    /**
     * Abstract base class for shader nodes.
     *
     * @abstract
     */
    class ShaderNode {
        /**
         * Create a node instance.
         *
         * @param {string} id - Validated ID from the graph configuration.
         * @param {string} uid - Stable GLSL-safe node UID.
         * @param {Params} params - Validated node instance parameters from the graph configuration.
         * @param {PortRefs} inputRefs - References to output ports of nodes this node takes on input, keyed by this node's input port names.
         * @param {object} [resolved] - Already resolved declarations (from graph analysis). Any member omitted is resolved from `params`.
         * @param {Ports} [resolved.inputPorts] - Resolved input port declarations.
         * @param {Ports} [resolved.outputPorts] - Resolved output port declarations.
         * @param {SourceSlots} [resolved.sourceSlots] - Resolved source slot declarations.
         */
        constructor(id, uid, params, inputRefs, resolved = {}) {
            /**
             * @private
             * @type {string}
             */
            this._id = id;

            /**
             * @private
             * @type {string}
             */
            this._uid = uid;

            /**
             * @private
             * @type {Params}
             */
            this._params = params;

            /**
             * @private
             * @type {PortRefs}
             */
            this._inputRefs = inputRefs;

            /**
             * @private
             * @type {Ports}
             */
            this._inputPorts = resolved.inputPorts || this.constructor.resolveInputPorts(this._params);

            /**
             * @private
             * @type {Ports}
             */
            this._outputPorts = resolved.outputPorts || this.constructor.resolveOutputPorts(this._params);

            /**
             * @private
             * @type {SourceSlots}
             */
            this._sourceSlots = resolved.sourceSlots || this.constructor.resolveSourceSlots(this._params);
        }

        /**
         * Helper to keep the name in logs and errors consistent.
         *
         * Includes the registered type for subclasses, since node classes are usually anonymous.
         *
         * @type {string}
         */
        static get nameForLogs() {
            if (this === ShaderNode || this.type === ShaderNode.type) {
                return "ShaderNode";
            }

            try {
                return `ShaderNode<${this.type()}>`;
            } catch (e) {
                return "ShaderNode";
            }
        }

        /**
         * Registered node type.
         *
         * Override REQUIRED.
         *
         * The returned value is the stable public identifier used in graph node configurations.
         * It should be unique among registered ShaderNodes.
         *
         * @abstract
         * @returns {string} Unique registered node type.
         * @throws {Error} Thrown by the base implementation.
         */
        static type() {
            throw new Error(`{${this.nameForLogs}.type()} must be implemented.`);
        }

        /**
         * Human-readable display name for the node.
         *
         * Override RECOMMENDED.
         *
         * @returns {string}
         */
        static displayName() {
            return this.type();
        }

        /**
         * Human-readable description of the node.
         *
         * Override RECOMMENDED.
         *
         * @returns {string}
         */
        static description() {
            return "";
        }

        /**
         * Optional documentation-only static input port docs.
         *
         * Override RECOMMENDED when the node overrides `resolveInputPorts()`.
         *
         * This descriptor is used by ShaderConfigurator for generated documentation,
         * schema metadata, and node palettes.
         *
         * @returns {PortsDocs}
         */
        static inputDocs() {
            return [];
        }

        /**
         * Optional documentation-only static output port docs.
         *
         * Override RECOMMENDED.
         *
         * This descriptor is used by ShaderConfigurator for generated documentation,
         * schema metadata, and node palettes.
         *
         * @returns {PortsDocs}
         */
        static outputDocs() {
            return [];
        }

        /**
         * Schemas describing the expected shapes of parameters in the configuration.
         *
         * Override REQUIRED.
         *
         * @abstract
         * @returns {ParamSchemas} Parameter schemas keyed by parameter name.
         * @throws {Error} Thrown by the base implementation.
         */
        static paramSchemas() {
            throw new Error(`{${this.nameForLogs}.paramSchemas()} must be implemented.`);
        }

        /**
         * @returns {ControlDefinitions}
         */
        static controlDefinitions() {
            return new Map();
        }

        /**
         * Returns source slot declarations based on supplied parameters.
         *
         * Override when the node samples sources. The base implementation declares none.
         *
         * Declares what source slots a node instance with the given parameters exposes.
         * Return an empty `Map` if the node instance does not expose any source slots.
         *
         * @param {Params} params - Validated node instance parameters.
         * @returns {SourceSlots} Source slot declarations keyed by source slot index.
         */
        static resolveSourceSlots(params) {
            return new Map();
        }

        /**
         * Returns input port declarations based on supplied parameters.
         *
         * Override when the node takes inputs. The base implementation declares none.
         *
         * Declares what input ports a node instance with the given parameters exposes.
         * Return an empty `Map` if the node instance does not expose any input ports.
         *
         * @param {Params} params - Validated node instance parameters.
         * @returns {Ports} Input port declarations keyed by port name.
         */
        static resolveInputPorts(params) {
            return new Map();
        }

        /**
         * Returns output port declarations based on supplied parameters.
         *
         * Override REQUIRED.
         *
         * Declares what output ports a node instance with the given parameters exposes.
         * Registration rejects classes that do not override it: a node without outputs cannot be used.
         *
         * @abstract
         * @param {Params} params - Validated node instance parameters.
         * @returns {Ports} Output port declarations keyed by port name.
         */
        static resolveOutputPorts(params) {
            throw new Error(`{${this.nameForLogs}.resolveOutputPorts()} must be implemented.`);
        }

        /**
         * Default parameter values parsed from `paramSchemas()`.
         *
         * Helper static method. Do NOT override.
         *
         * Does not validate the default values against the schemas.
         *
         * @returns {Params} Default parameter values keyed by parameter name.
         */
        static defaultParams() {
            let cached = _defaultParamsCache.get(this);

            if (cached === undefined) {
                cached = {};

                for (const [paramName, paramSchema] of this.paramSchemas().entries()) {
                    if (Object.hasOwn(paramSchema, "default")) {
                        cached[paramName] = paramSchema.default;
                    }
                }

                _defaultParamsCache.set(this, cached);
            }

            return structuredClone(cached);
        }

        /**
         * Node ID from the graph configuration.
         *
         * @type {string}
         */
        get id() {
            return this._id;
        }

        /**
         * Stable GLSL-safe node UID.
         *
         * @type {string}
         */
        get uid() {
            return this._uid;
        }

        /**
         * Validated node parameters from the graph configuration.
         *
         * Does not copy. Do NOT modify.
         *
         * @type {Readonly<Params>}
         */
        get params() {
            return this._params;
        }

        /**
         * Node instance source slot declarations.
         *
         * Helper getter. Do NOT override.
         *
         * Does not copy. Do NOT modify.
         *
         * @type {Readonly<SourceSlots>}
         */
        get sourceSlots() {
            return this._sourceSlots;
        }

        /**
         * Node instance input port declarations.
         *
         * Helper getter. Do NOT override.
         *
         * Does not copy. Do NOT modify.
         *
         * @type {Readonly<Ports>}
         */
        get inputPorts() {
            return this._inputPorts;
        }

        /**
         *
         * @returns {PortRefs}
         */
        get inputRefs() {
            return this._inputRefs;
        }

        /**
         * Node instance output port declarations.
         *
         * Helper getter. Do NOT override.
         *
         * Does not copy. Do NOT modify.
         *
         * @type {Readonly<Ports>}
         */
        get outputPorts() {
            return this._outputPorts;
        }

        /**
         * Compile this node into GLSL statements.
         *
         * Override REQUIRED.
         *
         * @abstract
         * @param {ShaderNodeCompileContext} context - Node compile context.
         * @returns {ShaderNodeCompileResult} GLSL statements.
         * @throws {Error} Thrown by the base implementation.
         */
        compile(context) {
            throw new Error(`{${this.constructor.nameForLogs}.compile()} must be implemented.`);
        }

        /**
         * Optional runtime hook, for nodes whose controls depend on each other at runtime
         * (e.g. syncing colormap steps with slider breaks, or rebuilding when a class count changes).
         *
         * Override when needed. The base implementation does nothing.
         *
         * Called through ShaderNodeGraph#init by the owning ShaderLayer, after its controls
         * have been initialized; called again on every re-initialization. Use it to register
         * control event handlers and to run any initial synchronization.
         *
         * @param {ShaderNodeInitContext} context - Node init context.
         */
        init(context) {
            // no-op
        }

        /**
         * Validates a param schemas map.
         *
         * Helper static method. Do NOT override.
         *
         * @param {*} raw - Raw param schemas map to validate. Must be a `Map` keyed by param name.
         * @param {string} [root="paramSchemas"] - Optional name for the param schemas map.
         * @returns {DiagnosticBag}
         */
        static validateParamSchemas(raw, root = "paramSchemas") {
            const diagnostics = new DiagnosticBag();

            if (!(raw instanceof Map)) {
                diagnostics.error(
                    "invalid-type",
                    `{${root}} must be a Map.`,
                );

                return diagnostics;
            }

            for (const [paramId, rawParamSchema] of raw.entries()) {
                if (typeof paramId !== "string" || paramId.length === 0) {
                    diagnostics.error(
                        "invalid-param-id",
                        `{${root}} keys must be non-empty strings; got '${String(paramId)}'.`,
                        {
                            details: {
                                paramId: paramId
                            },
                        },
                    );

                    continue;
                }

                diagnostics.reportAll(ShaderNode._validateParamSchema(rawParamSchema, paramId, root));
            }

            return diagnostics;
        }

        /**
         * Validates a params object against param schemas.
         *
         * Helper static method. Do NOT override.
         *
         * @param {*} raw - Raw params object to validate.
         * @param {ParamSchemas} paramSchemas - Param schemas map to validate against keyed by param name. Assumes the param schemas are valid.
         * @param {string} [root="params"] - Optional name for the root object.
         * @returns {DiagnosticBag} Array of validation diagnostics.
         */
        static validateParams(raw, paramSchemas, root = "params") {
            const diagnostics = new DiagnosticBag();

            if (!isPlainObject(raw)) {
                diagnostics.error(
                    "invalid-type",
                    `{${root}} must be a plain object.`,
                );

                return diagnostics;
            }

            for (const [paramId, paramSchema] of paramSchemas.entries()) {
                const rawValue = Object.hasOwn(raw, paramId) ? raw[paramId] : undefined;

                if (rawValue === undefined) {
                    if (paramSchema.default === undefined) {
                        diagnostics.error(
                            "missing-param",
                            `{${root}.${paramId}} is required.`,
                            {
                                details: {
                                    paramId: paramId
                                },
                            },
                        );
                    }

                    continue;
                }

                diagnostics.reportAll(ShaderNode._validateParam(rawValue, paramSchema, paramId, root));
            }

            for (const rawParamId of Object.keys(raw)) {
                if (!paramSchemas.has(rawParamId)) {
                    diagnostics.warning(
                        "unknown-param",
                        `{${root}.${rawParamId}} is not a known parameter.`,
                        {
                            details: {
                                paramId: rawParamId
                            },
                        },
                    );
                }
            }

            return diagnostics;
        }

        /**
         * @private
         * @param {*} raw
         * @param {string} paramId
         * @param {string} root
         * @param {string} [target]
         * @returns {Array<Diagnostic>} Array of validation diagnostics.
         */
        static _validateParamSchema(raw, paramId, root, target = paramId) {
            const path = `${root}.${target}`;

            if (!isPlainObject(raw)) {
                return [{
                    severity: "error",
                    code: "invalid-type",
                    message: `{${path}} must be a plain object.`,
                    details: {
                        paramId: paramId
                    },
                }];
            }

            const diagnostics = [];

            const title = raw.title;

            if (title !== undefined && typeof title !== "string") {
                diagnostics.push({
                    severity: "warning",
                    code: "invalid-type",
                    message: `{${path}.title} should be a string.`,
                    details: {
                        paramId: paramId
                    },
                });
            }

            const description = raw.description;

            if (description !== undefined && typeof description !== "string") {
                diagnostics.push({
                    severity: "warning",
                    code: "invalid-type",
                    message: `{${path}.description} should be a string.`,
                    details: {
                        paramId: paramId
                    },
                });
            }

            const type = raw.type;

            if (type === undefined) {
                diagnostics.push({
                    severity: "error",
                    code: "missing-entry",
                    message: `{${path}.type} is required.`,
                    details: {
                        paramId: paramId
                    },
                });

                return diagnostics;
            }

            const allowedKeys = _PARAM_SCHEMA_KEYS[type];

            if (allowedKeys !== undefined) {
                for (const key of Object.keys(raw)) {
                    if (!allowedKeys.includes(key)) {
                        diagnostics.push({
                            severity: "warning",
                            code: "unknown-schema-key",
                            message: `{${path}.${key}} is not a valid key for type '${type}' and is ignored.`,
                            details: {
                                paramId: paramId,
                                key: key,
                            },
                        });
                    }
                }
            }

            switch (type) {
                case "boolean": {
                    if (raw.default !== undefined) {
                        const defaultValueDiagnostics = ShaderNode._validateParam(
                            raw.default,
                            {
                                type: "boolean",
                            },
                            paramId,
                            root,
                            `${target}.default`,
                        );
                        diagnostics.push(...defaultValueDiagnostics);
                    }

                    break;
                }

                case "integer": {
                    let minimum;
                    let maximum;

                    if (raw.minimum !== undefined) {
                        if (!Number.isSafeInteger(raw.minimum)) {
                            diagnostics.push({
                                severity: "error",
                                code: "invalid-type",
                                message: `{${path}.minimum} must be an integer.`,
                                details: {
                                    paramId: paramId
                                },
                            });
                        } else {
                            minimum = raw.minimum;
                        }
                    }

                    if (raw.maximum !== undefined) {
                        if (!Number.isSafeInteger(raw.maximum)) {
                            diagnostics.push({
                                severity: "error",
                                code: "invalid-type",
                                message: `{${path}.maximum} must be an integer.`,
                                details: {
                                    paramId: paramId
                                },
                            });
                        } else {
                            maximum = raw.maximum;
                        }
                    }

                    if (minimum !== undefined && maximum !== undefined && minimum > maximum) {
                        diagnostics.push({
                            severity: "error",
                            code: "invalid-value",
                            message: `{${path}.minimum} must be less than or equal to {${path}.maximum}.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    if (raw.default !== undefined) {
                        const defaultValueDiagnostics = ShaderNode._validateParam(
                            raw.default,
                            {
                                type: "integer",
                                minimum: minimum,
                                maximum: maximum,
                            },
                            paramId,
                            root,
                            `${target}.default`,
                        );
                        diagnostics.push(...defaultValueDiagnostics);
                    }

                    break;
                }

                case "number": {
                    let minimum;
                    let maximum;

                    if (raw.minimum !== undefined) {
                        if (!Number.isFinite(raw.minimum)) {
                            diagnostics.push({
                                severity: "error",
                                code: "invalid-type",
                                message: `{${path}.minimum} must be a (finite) number.`,
                                details: {
                                    paramId: paramId
                                },
                            });
                        } else {
                            minimum = raw.minimum;
                        }
                    }

                    if (raw.maximum !== undefined) {
                        if (!Number.isFinite(raw.maximum)) {
                            diagnostics.push({
                                severity: "error",
                                code: "invalid-type",
                                message: `{${path}.maximum} must be a (finite) number.`,
                                details: {
                                    paramId: paramId
                                },
                            });
                        } else {
                            maximum = raw.maximum;
                        }
                    }

                    if (minimum !== undefined && maximum !== undefined && minimum > maximum) {
                        diagnostics.push({
                            severity: "error",
                            code: "invalid-value",
                            message: `{${path}.minimum} must be less than or equal to {${path}.maximum}.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    if (raw.default !== undefined) {
                        const defaultValueDiagnostics = ShaderNode._validateParam(
                            raw.default,
                            {
                                type: "number",
                                minimum: minimum,
                                maximum: maximum,
                            },
                            paramId,
                            root,
                            `${target}.default`,
                        );
                        diagnostics.push(...defaultValueDiagnostics);
                    }

                    break;
                }

                case "string": {
                    let minLength;
                    let maxLength;

                    if (raw.minLength !== undefined) {
                        if (!Number.isSafeInteger(raw.minLength)) {
                            diagnostics.push({
                                severity: "error",
                                code: "invalid-type",
                                message: `{${path}.minLength} must be an integer.`,
                                details: {
                                    paramId: paramId
                                },
                            });
                        } else {
                            if (raw.minLength < 0) {
                                diagnostics.push({
                                    severity: "error",
                                    code: "invalid-value",
                                    message: `{${path}.minLength} must be non-negative.`,
                                    details: {
                                        paramId: paramId
                                    },
                                });
                            } else {
                                minLength = raw.minLength;
                            }
                        }
                    }

                    if (raw.maxLength !== undefined) {
                        if (!Number.isSafeInteger(raw.maxLength)) {
                            diagnostics.push({
                                severity: "error",
                                code: "invalid-type",
                                message: `{${path}.maxLength} must be an integer.`,
                                details: {
                                    paramId: paramId
                                },
                            });
                        } else {
                            if (raw.maxLength < 0) {
                                diagnostics.push({
                                    severity: "error",
                                    code: "invalid-value",
                                    message: `{${path}.maxLength} must be non-negative.`,
                                    details: {
                                        paramId: paramId
                                    },
                                });
                            } else {
                                maxLength = raw.maxLength;
                            }
                        }
                    }

                    if (minLength !== undefined && maxLength !== undefined && minLength > maxLength) {
                        diagnostics.push({
                            severity: "error",
                            code: "invalid-value",
                            message: `{${path}.minLength} must be less than or equal to {${path}.maxLength}.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    if (raw.default !== undefined) {
                        const defaultValueDiagnostics = ShaderNode._validateParam(
                            raw.default,
                            {
                                type: "string",
                                minLength: minLength,
                                maxLength: maxLength,
                            },
                            paramId,
                            root,
                            `${target}.default`,
                        );
                        diagnostics.push(...defaultValueDiagnostics);
                    }

                    break;
                }

                case "array": {
                    let itemSchema;

                    if (raw.itemSchema === undefined) {
                        diagnostics.push({
                            severity: "error",
                            code: "missing-entry",
                            message: `{${path}.itemSchema} is required.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    } else {
                        const itemSchemaDiagnostics = ShaderNode._validateParamSchema(
                            raw.itemSchema,
                            paramId,
                            root,
                            `${target}.itemSchema`,
                        );

                        const itemSchemaHasErrors = itemSchemaDiagnostics.some(
                            diagnostic => diagnostic.severity === "error"
                        );

                        if (!itemSchemaHasErrors) {
                            itemSchema = raw.itemSchema;
                        }

                        diagnostics.push(...itemSchemaDiagnostics);
                    }

                    let minItemCount;
                    let maxItemCount;

                    if (raw.minItemCount !== undefined) {
                        if (!Number.isSafeInteger(raw.minItemCount)) {
                            diagnostics.push({
                                severity: "error",
                                code: "invalid-type",
                                message: `{${path}.minItemCount} must be an integer.`,
                                details: {
                                    paramId: paramId
                                },
                            });
                        } else {
                            if (raw.minItemCount < 0) {
                                diagnostics.push({
                                    severity: "error",
                                    code: "invalid-value",
                                    message: `{${path}.minItemCount} must be non-negative.`,
                                    details: {
                                        paramId: paramId
                                    },
                                });
                            } else {
                                minItemCount = raw.minItemCount;
                            }
                        }
                    }

                    if (raw.maxItemCount !== undefined) {
                        if (!Number.isSafeInteger(raw.maxItemCount)) {
                            diagnostics.push({
                                severity: "error",
                                code: "invalid-type",
                                message: `{${path}.maxItemCount} must be an integer.`,
                                details: {
                                    paramId: paramId
                                },
                            });
                        } else {
                            if (raw.maxItemCount < 0) {
                                diagnostics.push({
                                    severity: "error",
                                    code: "invalid-value",
                                    message: `{${path}.maxItemCount} must be non-negative.`,
                                    details: {
                                        paramId: paramId
                                    },
                                });
                            } else {
                                maxItemCount = raw.maxItemCount;
                            }
                        }
                    }

                    if (minItemCount !== undefined && maxItemCount !== undefined && minItemCount > maxItemCount) {
                        diagnostics.push({
                            severity: "error",
                            code: "invalid-value",
                            message: `{${path}.minItemCount} must be less than or equal to {${path}.maxItemCount}.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    if (raw.default !== undefined && itemSchema !== undefined) {
                        const defaultValueDiagnostics = ShaderNode._validateParam(
                            raw.default,
                            {
                                type: "array",
                                itemSchema: itemSchema,
                                minItemCount: minItemCount,
                                maxItemCount: maxItemCount,
                            },
                            paramId,
                            root,
                            `${target}.default`,
                        );
                        diagnostics.push(...defaultValueDiagnostics);
                    }

                    break;
                }

                default: {
                    diagnostics.push({
                        severity: "error",
                        code: "invalid-value",
                        message: `{${path}.type} must be one of ${[...VALID_PARAM_TYPES].join(", ")}.`,
                        details: {
                            paramId: paramId
                        },
                    });
                    break;
                }
            }

            return diagnostics;
        }

        /**
         * @private
         * @param {*} raw
         * @param {ParamSchema} paramSchema
         * @param {string} paramId
         * @param {string} root
         * @param {string} [target]
         * @returns {Array<Diagnostic>} Array of validation diagnostics.
         */
        static _validateParam(raw, paramSchema, paramId, root, target = paramId) {
            const path = `${root}.${target}`;

            const diagnostics = [];

            switch (paramSchema.type) {
                case "boolean": {
                    if (typeof raw !== "boolean") {
                        diagnostics.push({
                            severity: "error",
                            code: "invalid-type",
                            message: `{${path}} must be a boolean.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    break;
                }

                case "integer": {
                    if (!Number.isSafeInteger(raw)) {
                        diagnostics.push({
                            severity: "error",
                            code: "invalid-type",
                            message: `{${path}} must be an integer.`,
                            details: {
                                paramId: paramId
                            },
                        });

                        break;
                    }

                    const minimum = paramSchema.minimum;
                    const maximum = paramSchema.maximum;

                    if (minimum !== undefined && raw < minimum) {
                        diagnostics.push({
                            severity: "error",
                            code: "below-minimum",
                            message: `{${path}} is below the minimum of ${minimum}.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    if (maximum !== undefined && raw > maximum) {
                        diagnostics.push({
                            severity: "error",
                            code: "above-maximum",
                            message: `{${path}} is above the maximum of ${maximum}.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    break;
                }

                case "number": {
                    if (!Number.isFinite(raw)) {
                        diagnostics.push({
                            severity: "error",
                            code: "invalid-type",
                            message: `{${path}} must be a (finite) number.`,
                            details: {
                                paramId: paramId
                            },
                        });

                        break;
                    }

                    const minimum = paramSchema.minimum;
                    const maximum = paramSchema.maximum;

                    if (minimum !== undefined && raw < minimum) {
                        diagnostics.push({
                            severity: "error",
                            code: "below-minimum",
                            message: `{${path}} is below the minimum of ${minimum}.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    if (maximum !== undefined && raw > maximum) {
                        diagnostics.push({
                            severity: "error",
                            code: "above-maximum",
                            message: `{${path}} is above the maximum of ${maximum}.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    break;
                }

                case "string": {
                    if (typeof raw !== "string") {
                        diagnostics.push({
                            severity: "error",
                            code: "invalid-type",
                            message: `{${path}} must be a string.`,
                            details: {
                                paramId: paramId
                            },
                        });

                        break;
                    }

                    const length = raw.length;

                    const minLength = paramSchema.minLength;
                    const maxLength = paramSchema.maxLength;

                    if (minLength !== undefined && length < minLength) {
                        diagnostics.push({
                            severity: "error",
                            code: "below-minimum-length",
                            message: `{${path}} is below the minimum length of ${minLength}.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    if (maxLength !== undefined && length > maxLength) {
                        diagnostics.push({
                            severity: "error",
                            code: "above-maximum-length",
                            message: `{${path}} is above the maximum length of ${maxLength}.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    break;
                }

                case "array": {
                    if (!Array.isArray(raw)) {
                        diagnostics.push({
                            severity: "error",
                            code: "invalid-type",
                            message: `{${path}} must be an array.`,
                            details: {
                                paramId: paramId
                            },
                        });

                        break;
                    }

                    const itemCount = raw.length;

                    const minItemCount = paramSchema.minItemCount;
                    const maxItemCount = paramSchema.maxItemCount;

                    if (minItemCount !== undefined && itemCount < minItemCount) {
                        diagnostics.push({
                            severity: "error",
                            code: "below-minimum-item-count",
                            message: `{${path}} is below the minimum item count of ${minItemCount}.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    if (maxItemCount !== undefined && itemCount > maxItemCount) {
                        diagnostics.push({
                            severity: "error",
                            code: "above-maximum-item-count",
                            message: `{${path}} is above the maximum item count of ${maxItemCount}.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    const itemSchema = paramSchema.itemSchema;

                    for (const [index, rawItem] of raw.entries()) {
                        const result = ShaderNode._validateParam(
                            rawItem,
                            itemSchema,
                            paramId,
                            root,
                            `${target}[${index}]`,
                        );

                        diagnostics.push(...result);
                    }

                    break;
                }

                default:
                    // Throwing an Error because this is a problem with code, not with config.
                    throw new Error(`Invalid parameter schema type '${paramSchema.type}' for {${path}}.`);
            }

            return diagnostics;
        }
    }

    /**
     * Abstract base class for shader nodes.
     *
     * @abstract
     * @memberof OpenSeadragon.FlexRenderer
     */
    $.FlexRenderer.ShaderNode = ShaderNode;


    const _SHADER_NODE_REQUIRED_STATIC_OVERRIDES = Object.freeze(["type", "paramSchemas", "resolveOutputPorts"]);
    const _SHADER_NODE_REQUIRED_INSTANCE_OVERRIDES = Object.freeze(["compile"]);


    /**
     * A registry for shader node classes.
     */
    class ShaderNodeClassRegistry {
        /**
         * Helper to keep the name in logs and errors consistent.
         *
         * @type {string}
         */
        static get nameForLogs() {
            return "ShaderNodeClassRegistry";
        }

        /**
         * Registers a shader node class.
         *
         * If there is a class already registered under the same type as `ShaderNodeClass.type()`, it will be overwritten.
         *
         * @param {*} ShaderNodeClass - Shader node class to be registered.
         * @param {object} [options]
         * @param {boolean} [options.log=true] - Whether diagnostics should be logged.
         * @returns {{registered: boolean, diagnostics: DiagnosticBag}} `registered` is `true` if `ShaderNodeClass` was registered; `false` if it was rejected.
         */
        static register(ShaderNodeClass, { log = true } = {}) {
            const output = {
                registered: false,
                diagnostics: new DiagnosticBag(),
            };

            const type = ShaderNodeClassRegistry._parseShaderNodeClass(ShaderNodeClass, output.diagnostics);

            if (type !== null) {
                const registered = ShaderNodeClassRegistry._nodeClasses.get(type);

                if (registered !== undefined && registered !== ShaderNodeClass) {
                    output.diagnostics.warning(
                        "duplicate-shader-node-class-type",
                        `A ShaderNode class with type '${type}' is already registered and will be overwritten.`,
                        {
                            source: ShaderNodeClassRegistry.nameForLogs,
                            details: {
                                type: type,
                            }
                        },
                    );
                }

                ShaderNodeClassRegistry._nodeClasses.set(type, ShaderNodeClass);

                output.registered = true;
            }

            if (log) {
                logDiagnostics(output.diagnostics);
            }

            return output;
        }

        /**
         * Returns a registered ShaderNode class by its type.
         *
         * @param {string} type - The output of `type()` of the desired ShaderNode class.
         * @returns {typeof ShaderNode | undefined}
         */
        static get(type) {
            return ShaderNodeClassRegistry._nodeClasses.get(type);
        }

        /**
         * Returns all registered ShaderNode class types.
         *
         * @returns {Array<string>}
         */
        static availableTypes() {
            return Array.from(ShaderNodeClassRegistry._nodeClasses.keys());
        }

        /**
         * Returns all registered ShaderNode classes.
         *
         * @returns {Array<typeof ShaderNode>}
         */
        static availableShaderNodeClasses() {
            return Array.from(ShaderNodeClassRegistry._nodeClasses.values());
        }

        /**
         * @private
         * @param {*} ShaderNodeClass
         * @param {DiagnosticBag} diagnostics
         * @returns {string | null} Type string returned by `ShaderNodeClass.type()` on success, `null` otherwise.
         */
        static _parseShaderNodeClass(ShaderNodeClass, diagnostics) {
            if (typeof ShaderNodeClass !== "function" || !(ShaderNodeClass.prototype instanceof ShaderNode)) {
                diagnostics.error(
                    "shader-node-class-invalid-type",
                    `{ShaderNodeClass} must be a class extending ShaderNode.`,
                    {
                        source: ShaderNodeClassRegistry.nameForLogs,
                    }
                );
                return null;
            }

            let missingRequiredOverride = false;

            for (const method of _SHADER_NODE_REQUIRED_STATIC_OVERRIDES) {
                if (ShaderNodeClass[method] === ShaderNode[method]) {
                    diagnostics.error(
                        "shader-node-class-missing-override",
                        `{${ShaderNodeClass.nameForLogs}.${method}()} must be overridden.`,
                        {
                            source: ShaderNodeClassRegistry.nameForLogs,
                            details: {
                                method: method,
                            },
                        },
                    );

                    missingRequiredOverride = true;
                }
            }

            for (const method of _SHADER_NODE_REQUIRED_INSTANCE_OVERRIDES) {
                if (ShaderNodeClass.prototype[method] === ShaderNode.prototype[method]) {
                    diagnostics.error(
                        "shader-node-class-missing-override",
                        `{${ShaderNodeClass.nameForLogs}.${method}()} must be overridden.`,
                        {
                            source: ShaderNodeClassRegistry.nameForLogs,
                            details: {
                                method: method,
                            },
                        },
                    );

                    missingRequiredOverride = true;
                }
            }

            if (missingRequiredOverride) {
                return null;
            }

            let type;

            try {
                type = ShaderNodeClass.type();
            } catch (e) {
                diagnostics.error(
                    "shader-node-class-type-threw",
                    `{${ShaderNodeClass.nameForLogs}.type()} threw an error.`,
                    {
                        source: ShaderNodeClassRegistry.nameForLogs,
                        details: {
                            error: e,
                        },
                    },
                );
                return null;
            }

            if (typeof type !== "string" || type.length === 0) {
                diagnostics.error(
                    "shader-node-class-type-invalid-value",
                    `{${ShaderNodeClass.nameForLogs}.type()} must return a non-empty string.`,
                    {
                        source: ShaderNodeClassRegistry.nameForLogs,
                    }
                );
                return null;
            }

            let paramSchemas;

            try {
                paramSchemas = ShaderNodeClass.paramSchemas();
            } catch (e) {
                diagnostics.error(
                    "shader-node-class-param-schemas-threw",
                    `{${ShaderNodeClass.nameForLogs}.paramSchemas()} threw an error.`,
                    {
                        source: ShaderNodeClassRegistry.nameForLogs,
                        details: {
                            type: type,
                            error: e,
                        },
                    },
                );
                return null;
            }

            const paramSchemaDiagnostics = ShaderNode.validateParamSchemas(paramSchemas);

            if (paramSchemaDiagnostics.hasErrors) {
                diagnostics.error(
                    "shader-node-class-invalid-param-schemas",
                    `{${ShaderNodeClass.nameForLogs}.paramSchemas()} returned invalid param schemas.`,
                    {
                        source: ShaderNodeClassRegistry.nameForLogs,
                        details: {
                            type: type,
                            paramSchemaDiagnostics: paramSchemaDiagnostics,
                        },
                    },
                );
                return null;
            }

            if (paramSchemaDiagnostics.size > 0) {
                diagnostics.warning(
                    "shader-node-class-param-schemas-diagnostics",
                    `Validation of {${ShaderNodeClass.nameForLogs}.paramSchemas()} emitted diagnostics.`,
                    {
                        source: ShaderNodeClassRegistry.nameForLogs,
                        details: {
                            type: type,
                            paramSchemaDiagnostics: paramSchemaDiagnostics,
                        },
                    },
                );
            }

            return type;
        }
    }

    /**
     * Registered ShaderNode classes keyed by their `type()` output.
     *
     * @private
     * @type {Map<string, (typeof ShaderNode)>}
     */
    ShaderNodeClassRegistry._nodeClasses = new Map();

    /**
     * A registry for ShaderNode classes.
     *
     * @memberof OpenSeadragon.FlexRenderer
     */
    $.FlexRenderer.ShaderNodeClassRegistry = ShaderNodeClassRegistry;


    function getNodeControlName(nodeId, name) {
        return $.FlexRenderer.sanitizeKey(`m_${nodeId}_${name}`);
    }


    /**
     * Runtime helper passed to ShaderNode#init.
     *
     * @private
     */
    class ShaderNodeInitContext {
        /**
         * @param {OpenSeadragon.FlexRenderer.ShaderLayer} owner - Owning ShaderLayer.
         */
        constructor(owner) {
            /**
             * @private
             * @type {OpenSeadragon.FlexRenderer.ShaderLayer}
             */
            this._owner = owner;
        }

        /**
         * Return the owning layer's control instance for a node-local control name.
         *
         * @param {ShaderNode} node
         * @param {string} name - Node-local control name.
         * @returns {*} Control instance, or undefined when the owner has no such control.
         */
        getControl(node, name) {
            return this._owner[getNodeControlName(node.id, name)];
        }

        /**
         * Request a redraw: uniforms changed, the compiled program is still valid.
         */
        invalidate() {
            if (typeof this._owner.invalidate === "function") {
                this._owner.invalidate();
            }
        }

        /**
         * Request a rebuild: the generated GLSL depends on something that changed
         * (e.g. a class count), so the program must be compiled again.
         */
        rebuild() {
            if (typeof this._owner._refresh === "function") {
                this._owner._refresh();
            } else {
                this.invalidate();
            }
        }
    }

    /**
     * Compile-time helper passed to ShaderNode#compile.
     *
     * The context exposes resolved input expressions and stable output variable
     * allocation for one node node.
     *
     * @private
     */
    class ShaderNodeCompileContext {
        /**
         * Create a shader node compile context.
         *
         * @param {OpenSeadragon.FlexRenderer.ShaderLayer} owner - Owning ShaderLayer.
         * @param {OpenSeadragon.FlexRenderer.WebGLImplementation} backend - Rendering and compilation backend.
         * @param {CompiledOutputs} compiledOutputsPerNode - Currently available compiled outputs keyed by their name.
         */
        constructor(owner, backend, compiledOutputsPerNode) {
            /**
             * Owning ShaderLayer.
             *
             * @private
             * @type {OpenSeadragon.FlexRenderer.ShaderLayer}
             */
            this._owner = owner;

            /**
             * Rendering and compilation backend.
             *
             * @private
             * @type {OpenSeadragon.FlexRenderer.WebGLImplementation}
             */
            this._backend = backend;

            /**
             * @private
             * @type {CompiledOutputs}
             */
            this._compiledOutputsPerNode = compiledOutputsPerNode;
        }

        /**
         * Return a GLSL identifier unique across the whole program: prefixed with
         * the owning layer's uid, so it is safe for both statements and definitions.
         *
         * @param {ShaderNode} node
         * @param {string} name
         * @returns {string}
         */
        uniqueName(node, name) {
            return $.FlexRenderer.sanitizeKey(`${this._owner.uid}_${node.uid}_${name}`);
        }

        getControl(node, name) {
            return this._owner[getNodeControlName(node.id, name)];
        }

        /**
         * Return a GLSL expression that samples one channel from one source slot by numeric index.
         *
         * TODO: Move under backend?
         *
         * @param {number | string} sourceIndex - Source slot index or GLSL int expression.
         * @param {number | string} channelIndex - Source channel index or GLSL int expression.
         * @param {string} [textureCoords="v_texture_coords"] - GLSL vec2 expression used as texture coordinates.
         * @returns {string} GLSL expression returning float.
         * @throws {Error} Thrown when arguments are invalid.
         */
        sampleSourceChannel(sourceIndex, channelIndex, textureCoords = "v_texture_coords") {
            const indexExpr = (index, label) => {
                if (typeof index === "string") {
                    return index;
                }

                if (!Number.isInteger(index) || index < 0) {
                    throw new Error(`{${label}} must be a non-negative integer or GLSL expression.`);
                }

                return `${index}`;
            };

            const sourceExpr = indexExpr(sourceIndex, "sourceIndex");
            const channelExpr = indexExpr(channelIndex, "channelIndex");

            return `osd_channel(${sourceExpr}, ${channelExpr}, ${textureCoords})`;
        }

        /**
         * Return a GLSL expression that samples one to four channels from one source slot by numeric indexes.
         *
         * TODO: Move under backend?
         *
         * @param {number | string} sourceIndex - Source slot index or GLSL int expression.
         * @param {Array<number | string>} channelIndexes - Source channel indexes or GLSL int expressions. Must have at least 1 and at most 4 items.
         * @param {string} [textureCoords="v_texture_coords"] - GLSL vec2 expression used as texture coordinates.
         * @returns {string} GLSL expression returning float, vec2, vec3, or vec4.
         * @throws {Error} Thrown when arguments are invalid.
         */
        sampleSourceChannels(sourceIndex, channelIndexes, textureCoords = "v_texture_coords") {
            if (typeof sourceIndex !== "string" && (!Number.isInteger(sourceIndex) || sourceIndex < 0)) {
                throw new Error(`{sourceIndex} must be a non-negative integer or GLSL expression.`);
            }

            if (!Array.isArray(channelIndexes)) {
                throw new Error("{channelIndexes} must be an array.");
            }

            if (channelIndexes.length < 1 || channelIndexes.length > 4) {
                throw new Error(`{channelIndexes} must contain at least 1 and at most 4 channel indexes to be sampled into one GLSL value.`);
            }

            const samples = channelIndexes.map(channelIndex =>
                this.sampleSourceChannel(sourceIndex, channelIndex, textureCoords)
            );

            let glslExpr;

            if (samples.length === 1) {
                glslExpr = samples[0];
            } else {
                glslExpr = `vec${samples.length}(${samples.join(", ")})`;
            }

            return glslExpr;
        }

        /**
         * Return a GLSL ivec2 expression that holds the width and height of a source texture.
         *
         * @param {number} sourceIndex
         * @returns {string} GLSL expression returning ivec2.
         */
        getSourceDimensions(sourceIndex) {
            return this._backend.getTextureSize(sourceIndex);
        }

        /**
         * Return a GLSL expression for one input port.
         *
         * @param {ShaderNode} node
         * @param {string} portName - Input port name.
         * @returns {string} GLSL expression for the input.
         * @throws {Error} Thrown on implementation errors only (e.g. asking for an undeclared port); graph analysis already reports every config error that could reach here.
         */
        getInput(node, portName) {
            const destinationInputPort = node.inputPorts.get(portName);

            if (destinationInputPort === undefined) {
                throw new Error(`Node '${node.id}' has no input port '${portName}'.`);
            }

            const sourceOutputPortRef = node.inputRefs.get(portName);

            if (sourceOutputPortRef === undefined) {
                throw new Error(`Input '${portName}' of node '${node.id}' is not connected.`);
            }

            const sourceNodeOutputs = this._compiledOutputsPerNode.get(sourceOutputPortRef.nodeId);

            if (sourceNodeOutputs === undefined) {
                throw new Error(
                    `Input '${portName}' of node '${node.id}' references node '${sourceOutputPortRef.nodeId}', ` +
                    `which has not been compiled yet (wrong compile order).`
                );
            }

            const sourceOutput = sourceNodeOutputs.get(sourceOutputPortRef.portName);

            if (sourceOutput === undefined) {
                throw new Error(
                    `Input '${portName}' of node '${node.id}' references output ` +
                    `'${sourceOutputPortRef.nodeId}.${sourceOutputPortRef.portName}', which was not compiled.`
                );
            }

            if (sourceOutput.type !== destinationInputPort.type) {
                throw new Error(
                    `Input '${portName}' of node '${node.id}' expects '${destinationInputPort.type}' but ` +
                    `'${sourceOutputPortRef.nodeId}.${sourceOutputPortRef.portName}' provides '${sourceOutput.type}'.`
                );
            }

            return sourceOutput.expression;
        }
    }

    /**
     * Parsed node output reference.
     *
     * @typedef {object} PortRef
     * @property {string} nodeId - Referenced node ID.
     * @property {string} portName - Referenced port ID.
     */

    const portRefPattern = /^([A-Za-z0-9_]+)\.([A-Za-z0-9_]+)$/;

    /**
     * Parse a node port reference.
     *
     * @param {string} portRef - Port reference.
     * @param {string} [label="portRef"] - Optional label for the reference.
     * @returns {{result: PortRef, error: null} | {result: null, error: {code: string, message: string}}}
     */
    function parsePortRef(portRef, label = "portRef") {
        const match = portRefPattern.exec(portRef);

        if (match === null) {
            return {
                result: null,
                error: {
                    code: "invalid-syntax",
                    message: `{${label}} must use 'nodeId.portName' syntax.`,
                },
            };
        }

        return {
            result: {
                nodeId: match[1],
                portName: match[2],
            },
            error: null,
        };
    }

    /**
     * Runtime shader node graph.
     */
    class ShaderNodeGraph {
        /**
         * Create a runtime node graph.
         *
         * Callers should use `ShaderNodeGraph.fromConfig()` instead of constructing
         * this class directly.
         *
         * @param {Map<string, ShaderNode>} nodes - Instantiated reachable node nodes keyed by node ID.
         * @param {Array<string>} order - Topologically sorted IDs of nodes reachable from the graph output.
         * @param {PortRef} graphOutputRef - Reference to final graph output.
         * @param {ControlDefinitions} controlDefinitions
         * @param {SourceSlots} sourceSlots
         * @throws {Error} Thrown when preparedState was not produced by ShaderNodeGraphBuilder.
         */
        constructor(nodes, order, graphOutputRef, controlDefinitions, sourceSlots) {
            /**
             * @private
             * @type {Map<string, ShaderNode>}
             */
            this._nodes = nodes;

            /**
             * @private
             * @type {Array<string>}
             */
            this._order = order;

            /**
             * @private
             * @type {PortRef}
             */
            this._graphOutputRef = graphOutputRef;

            /**
             * @private
             * @type {ControlDefinitions}
             */
            this._controlDefinitions = controlDefinitions;

            /**
             * @private
             * @type {SourceSlots}
             */
            this._sourceSlots = sourceSlots;
        }

        /**
         * Analyze a node graph config.
         *
         * @param {*} config
         * @returns {{result: ShaderNodeGraphAnalysisResult | null, diagnostics: DiagnosticBag}} Structured analysis result.
         */
        static analyzeConfig(config) {
            const diagnostics = new DiagnosticBag();

            if (!isPlainObject(config)) {
                diagnostics.error(
                    "invalid-graph-configuration-type",
                    `{graph} must be a plain object.`,
                );

                return {
                    result: null,
                    diagnostics: diagnostics,
                };
            }

            let rawNodeConfigs = config.nodes;

            if (rawNodeConfigs === undefined) {
                diagnostics.error(
                    "missing-nodes-configuration",
                    `{graph.nodes} is required.`,
                );
            } else if (!isPlainObject(rawNodeConfigs)) {
                diagnostics.error(
                    "nodes-configuration-invalid-type",
                    `{graph.nodes} must be a plain object.`,
                );

                rawNodeConfigs = undefined;
            }

            let rawGraphOutputRef = config.output;

            if (rawGraphOutputRef === undefined) {
                diagnostics.error(
                    "missing-graph-output",
                    `{graph.output} is required.`,
                );
            } else if (typeof rawGraphOutputRef !== "string") {
                diagnostics.error(
                    "graph-output-invalid-type",
                    `{graph.output} must be a string.`,
                );

                rawGraphOutputRef = undefined;
            }

            if (rawNodeConfigs === undefined) {
                return {
                    result: null,
                    diagnostics: diagnostics,
                };
            }

            const nodes = ShaderNodeGraph._analyzeNodes(rawNodeConfigs, diagnostics);

            if (rawGraphOutputRef === undefined) {
                return {
                    result: null,
                    diagnostics: diagnostics,
                };
            }

            const graphOutputRef = ShaderNodeGraph._parseGraphOutputRef(rawGraphOutputRef, nodes, diagnostics);

            if (graphOutputRef === null) {
                return {
                    result: null,
                    diagnostics: diagnostics,
                };
            }

            const order = ShaderNodeGraph._analyzeTopology(nodes, graphOutputRef, diagnostics);

            if (order === null) {
                return {
                    result: null,
                    diagnostics: diagnostics,
                };
            }

            const controlDefinitions = ShaderNodeGraph._collectControlDefinitions(nodes, order, diagnostics);
            const sourceSlots = ShaderNodeGraph._collectSourceSlots(nodes, order, diagnostics);

            return {
                result: {
                    nodes: nodes,
                    order: order,
                    graphOutputRef: graphOutputRef,
                    controlDefinitions: controlDefinitions,
                    sourceSlots: sourceSlots,
                },
                diagnostics: diagnostics,
            };
        }

        /**
         * Analyze a node graph config and build the runtime graph from it.
         *
         * Does not throw for config errors: they are reported in `diagnostics` and `result` is null.
         *
         * @param {*} config
         * @returns {{result: ShaderNodeGraph | null, diagnostics: DiagnosticBag}} Runtime graph, or null when the config has errors.
         */
        static createFromConfig(config) {
            const { result: analysis, diagnostics } = ShaderNodeGraph.analyzeConfig(config);

            if (analysis === null || diagnostics.hasErrors) {
                return {
                    result: null,
                    diagnostics: diagnostics,
                };
            }

            const nodes = new Map();

            for (const nodeId of analysis.order) {
                const nodeAnalysis = analysis.nodes.get(nodeId);

                const node = new nodeAnalysis.NodeClass(
                    nodeId,
                    $.FlexRenderer.sanitizeKey(nodeId),
                    nodeAnalysis.params,
                    nodeAnalysis.inputRefs,
                    {
                        inputPorts: nodeAnalysis.inputPorts,
                        outputPorts: nodeAnalysis.outputPorts,
                        sourceSlots: nodeAnalysis.sourceSlots || new Map(),
                    },
                );

                nodes.set(nodeId, node);
            }

            return {
                result: new ShaderNodeGraph(
                    nodes,
                    analysis.order,
                    analysis.graphOutputRef,
                    analysis.controlDefinitions,
                    analysis.sourceSlots,
                ),
                diagnostics: diagnostics,
            };
        }

        /**
         * Return flattened UI control definitions exposed by graph nodes.
         *
         * @returns {ControlDefinitions} Flattened control definitions keyed by ShaderLayer control name.
         */
        getControlDefinitions() {
            return this._controlDefinitions;
        }

        /**
         * Return flattened source slots exposed by graph nodes.
         *
         * @returns {SourceSlots} Flattened control definitions keyed by ShaderLayer index.
         */
        getSourceSlots() {
            return this._sourceSlots;
        }

        /**
         * Compile the graph into GLSL definitions and execution code.
         *
         * The compiler walks nodes in topological order, resolves
         * input expressions, asks each ShaderNode to compile itself, validates compiled
         * outputs against declared output ports, and emits the final graph return.
         *
         * @param {OpenSeadragon.FlexRenderer.ShaderLayer} owner - Owning shader layer.
         * @param {OpenSeadragon.FlexRenderer.WebGLImplementation} backend
         * @returns {ShaderNodeGraphCompileResult} Compiled graph definitions and execution body.
         * @throws {Error} Thrown on node implementation errors only (e.g. a node not compiling a declared output).
         */
        compile(owner, backend) {
            return this._compile(owner, backend);
        }

        /**
         * Run the runtime hook (ShaderNode#init) of every node, in compile order.
         *
         * The owning ShaderLayer calls this after its controls have been initialized,
         * i.e. at the end of its own `init()`.
         *
         * @param {OpenSeadragon.FlexRenderer.ShaderLayer} owner - Owning shader layer.
         */
        init(owner) {
            const context = new ShaderNodeInitContext(owner);

            for (const nodeId of this._order) {
                this._nodes.get(nodeId).init(context);
            }
        }

        /**
         * Analyze the node configuration object.
         *
         * @private
         * @param {Object<*, *>} rawNodeConfigs - Raw node configuration object keyed by node ID.
         * @param {DiagnosticBag} diagnostics
         * @returns {Map<string, NodeAnalysisResult | null>} Results keyed by node ID; `null` for nodes that failed analysis.
         */
        static _analyzeNodes(rawNodeConfigs, diagnostics) {
            const nodes = new Map();

            for (const nodeId of Object.keys(rawNodeConfigs)) {
                nodes.set(nodeId, ShaderNodeGraph._analyzeNode(nodeId, rawNodeConfigs, diagnostics));
            }

            return nodes;
        }

        /**
         * Analyze one node's configuration.
         *
         * @private
         * @param {string} rawTargetNodeId - ID of node to analyze.
         * @param {Object<*, *>} rawNodeConfigs - Raw node configuration object keyed by node ID.
         * @param {DiagnosticBag} diagnostics
         * @returns {NodeAnalysisResult | null}
         */
        static _analyzeNode(rawTargetNodeId, rawNodeConfigs, diagnostics) {
            // if (typeof rawTargetNodeId !== "string") {
            //     output.diagnostics.push({
            //         severity: "error",
            //         code: "node-id-invalid-type",
            //         message: `Node ID '${rawTargetNodeId}' is not a string.`,
            //         details: {
            //             nodeId: rawTargetNodeId,
            //         }
            //     });
            //
            //     return output;
            // }

            if (!$.FlexRenderer.idPattern.test(rawTargetNodeId)) {
                diagnostics.error(
                    "node-id-invalid-value",
                    `Node ID '${rawTargetNodeId}' is not GLSL-safe.`,
                    {
                        details: {
                            nodeId: rawTargetNodeId,
                        },
                    },
                );

                return null;
            }

            const targetNodeConfig = rawNodeConfigs[rawTargetNodeId];

            if (!isPlainObject(targetNodeConfig)) {
                diagnostics.report({
                    severity: "error",
                    code: "invalid-node-config-type",
                    message: `Configuration for node '${rawTargetNodeId}' must be a plain object.`,
                    details: {
                        nodeId: rawTargetNodeId,
                    }
                });

                return null;
            }

            let params = targetNodeConfig.params;

            if (params === undefined) {
                params = {};
            }

            if (!isPlainObject(params)) {
                diagnostics.report({
                    severity: "error",
                    code: "invalid-node-params-type",
                    message: `{params} in configuration of node '${rawTargetNodeId}' must be a plain object.`,
                    details: {
                        nodeId: rawTargetNodeId,
                    }
                });

                params = undefined;
            }

            let inputRefs = targetNodeConfig.inputs;

            if (inputRefs === undefined) {
                inputRefs = {};
            }

            if (!isPlainObject(inputRefs)) {
                diagnostics.report({
                    severity: "error",
                    code: "invalid-node-inputs-type",
                    message: `{inputs} in configuration of node '${rawTargetNodeId}' must be a plain object.`,
                    details: {
                        nodeId: rawTargetNodeId,
                    }
                });

                inputRefs = undefined;
            }

            let controlConfigs = targetNodeConfig.controls;

            if (controlConfigs === undefined) {
                controlConfigs = {};
            }

            if (!isPlainObject(controlConfigs)) {
                diagnostics.report({
                    severity: "error",
                    code: "invalid-node-controls-type",
                    message: `{controls} in configuration of node '${rawTargetNodeId}' must be a plain object.`,
                    details: {
                        nodeId: rawTargetNodeId,
                    }
                });

                controlConfigs = undefined;
            }

            let nodeType = targetNodeConfig.type;

            if (typeof nodeType !== "string" || nodeType.length === 0) {
                diagnostics.report({
                    severity: "error",
                    code: "invalid-node-type",
                    message: `{type} in configuration of node '${rawTargetNodeId}' must be a non-empty string.`,
                    details: {
                        nodeId: rawTargetNodeId,
                    }
                });

                nodeType = undefined;
            }

            if (params === undefined || inputRefs === undefined || controlConfigs === undefined || nodeType === undefined) {
                return null;
            }

            const NodeClass = ShaderNodeClassRegistry.get(nodeType);

            if (NodeClass === undefined) {
                diagnostics.report({
                    severity: "error",
                    code: "unknown-node-type",
                    message: `Unknown node type '${nodeType}' for node '${rawTargetNodeId}'.`,
                    details: {
                        nodeId: rawTargetNodeId,
                    }
                });

                return null;
            }

            const paramSchemas = NodeClass.paramSchemas();

            const paramDiagnostics = ShaderNode.validateParams(params, paramSchemas);

            if (paramDiagnostics.hasErrors) {
                diagnostics.error(
                    "node-param-validation-failed",
                    `{params} in configuration of node '${rawTargetNodeId}' are invalid.`,
                    {
                        details: {
                            nodeId: rawTargetNodeId,
                            nodeType: nodeType,
                            paramDiagnostics: paramDiagnostics,
                        }
                    },
                );

                return null;
            }

            if (paramDiagnostics.size > 0) {
                diagnostics.info(
                    "node-param-validation",
                    `Validation of {params} in configuration of node '${rawTargetNodeId}' emitted diagnostics.`,
                    {
                        details: {
                            nodeId: rawTargetNodeId,
                            nodeType: nodeType,
                            paramDiagnostics: paramDiagnostics,
                        }
                    },
                );
            }

            const resolvedParams = NodeClass.defaultParams();

            for (const paramId of paramSchemas.keys()) {
                if (Object.hasOwn(params, paramId) && params[paramId] !== undefined) {
                    resolvedParams[paramId] = structuredClone(params[paramId]);
                }
            }

            const node = {};

            node.NodeClass = NodeClass;
            node.params = resolvedParams;

            // Should be validated at registration.
            node.controlDefinitions = NodeClass.controlDefinitions();

            node.controlConfigs = new Map();

            for (const controlName of Object.keys(controlConfigs)) {
                if (!node.controlDefinitions.get(controlName)) {
                    diagnostics.warning(
                        "unknown-control",
                        `{controls} in configuration of node '${rawTargetNodeId}' reference an unknown control '${controlName}' for node type '${nodeType}'.`,
                        {
                            details: {
                                nodeId: rawTargetNodeId,
                                nodeType: nodeType,
                                controlName: controlName,
                            },
                        },
                    );

                    continue;
                }

                node.controlConfigs.set(controlName, structuredClone(controlConfigs[controlName]));
            }

            try {
                node.sourceSlots = NodeClass.resolveSourceSlots(resolvedParams);
            } catch (e) {
                diagnostics.report({
                    severity: "warning",  // only a warning because it is currently not necessary for compilation or operation
                    code: "node-source-slot-resolution-threw",
                    message: `The implementation of {resolveSourceSlots} of node type '${nodeType}' threw an error and the node type might not function properly.`,
                    details: {
                        nodeId: rawTargetNodeId,
                        nodeType: nodeType,
                        error: { message: e.message, stack: e.stack },
                    }
                });

                node.sourceSlots = null;
            }

            try {
                node.inputPorts = NodeClass.resolveInputPorts(resolvedParams);
            } catch (e) {
                diagnostics.report({
                    severity: "error",
                    code: "node-inputs-resolution-threw",
                    message: `The implementation of {resolveInputPorts} of node type '${nodeType}' threw an error and the node type will not function properly. Do not use this node type.`,
                    details: {
                        nodeId: rawTargetNodeId,
                        nodeType: nodeType,
                        error: { message: e.message, stack: e.stack },
                    }
                });

                node.inputPorts = null;
            }

            node.inputRefs = new Map();

            for (const inputName of Object.keys(inputRefs)) {
                if (node.inputPorts !== null && !node.inputPorts.has(inputName)) {
                    diagnostics.report({
                        severity: "warning",
                        code: "unknown-input-port",
                        message: `{inputs} in configuration of node '${rawTargetNodeId}' reference an unknown input port '${inputName}' for node type '${nodeType}'.`,
                        details: {
                            nodeId: rawTargetNodeId,
                            nodeType: nodeType,
                            inputPortName: inputName,
                        }
                    });
                }

                const inputRef = inputRefs[inputName];

                const { result, error } = parsePortRef(
                    inputRef,
                    `nodes[${rawTargetNodeId}].inputs[${inputName}]`,
                );

                if (result === null) {
                    diagnostics.error(
                        "node-input-reference-parsing-failed",
                        `Parsing of reference for input '${inputName}' in {inputs} in configuration of node '${rawTargetNodeId}' failed.`,
                        {
                            details: {
                                nodeId: rawTargetNodeId,
                                inputPortName: inputName,
                                inputRef: inputRef,
                                reason: error,
                            },
                        },
                    );

                    continue;
                }

                node.inputRefs.set(inputName, result);
            }

            if (node.inputPorts !== null) {
                for (const inputName of node.inputPorts.keys()) {
                    if (node.inputRefs.has(inputName)) {
                        continue;
                    }

                    diagnostics.report({
                        severity: "error",
                        code: "missing-input",
                        message: `{inputs} in configuration of node '${rawTargetNodeId}' is missing an input for input port '${inputName}' for node type '${nodeType}'.`,
                        details: {
                            nodeId: rawTargetNodeId,
                            inputPortName: inputName,
                        }
                    });
                }
            }

            try {
                node.outputPorts = NodeClass.resolveOutputPorts(resolvedParams);
            } catch (e) {
                diagnostics.report({
                    severity: "error",
                    code: "node-output-resolution-threw",
                    message: `The implementation of {resolveOutputPorts} of node type '${nodeType}' threw an error and the node type will not function properly. Do not use this node type.`,
                    details: {
                        nodeId: rawTargetNodeId,
                        nodeType: nodeType,
                        error: { message: e.message, stack: e.stack },
                    }
                });

                node.outputPorts = null;
            }

            return node;
        }

        /**
         * Validate the final graph output reference.
         *
         * @private
         * @param {string} rawGraphOutputRef
         * @param {Map<string, NodeAnalysisResult | null>} nodes
         * @param {DiagnosticBag} diagnostics
         * @returns {PortRef | null}
         */
        static _parseGraphOutputRef(rawGraphOutputRef, nodes, diagnostics) {
            const { result: graphOutputRef, error } = parsePortRef(rawGraphOutputRef, "graph.output");

            if (graphOutputRef === null) {
                diagnostics.report({
                    severity: "error",
                    code: `graph-output-${error.code}`,
                    message: `${error.message}`,
                });

                return null;
            }

            const graphOutputNode = nodes.get(graphOutputRef.nodeId);

            if (graphOutputNode === undefined) {
                diagnostics.report({
                    severity: "error",
                    code: "unknown-graph-output-node",
                    message: `graph.output references unknown node '${graphOutputRef.nodeId}'.`,
                });

                return null;
            }

            if (graphOutputNode === null || graphOutputNode.outputPorts === null) {
                return null;  // node failed analysis
            }

            const graphOutputPort = graphOutputNode.outputPorts.get(graphOutputRef.portName);

            if (graphOutputPort === undefined) {
                diagnostics.report({
                    severity: "error",
                    code: "unknown-graph-output-port",
                    message: `graph.output references unknown output port '${graphOutputRef.portName}' of node '${graphOutputRef.nodeId}'.`,
                });

                return null;
            }

            return graphOutputRef;
        }

        /**
         * Uses DFS to find nodes reachable from the graph output and their compile order.
         *
         * @private
         * @param nodes
         * @param graphOutputRef
         * @param {DiagnosticBag} diagnostics
         * @returns {Array<string> | null}
         */
        static _analyzeTopology(nodes, graphOutputRef, diagnostics) {
            let order = [];

            const state = new Map();  // node ID -> "visiting", "visited"
            const path = [];

            const visit = (nodeId) => {
                const s = state.get(nodeId);

                if (s === "visited") {
                    return;
                }

                if (s === "visiting") {
                    const cycle = [...path.slice(path.indexOf(nodeId)), nodeId];

                    diagnostics.error(
                        "graph-cycle",
                        `Graph cycle detected: ${cycle.join(" -> ")}.`,
                        {
                            details: {
                                cycle: cycle,
                            }
                        },
                    );

                    order = null;

                    return;
                }

                state.set(nodeId, "visiting");
                path.push(nodeId);

                const node = nodes.get(nodeId);

                if (node !== null) {   // null = node failed analysis
                    for (const [inputName, inputRef] of node.inputRefs.entries()) {
                        if (inputRef === null) {
                            continue;   // failed parse, already reported
                        }

                        const otherNode = nodes.get(inputRef.nodeId);

                        if (otherNode === undefined) {
                            diagnostics.error(
                                "unknown-node",
                                `Input '${inputName}' of node '${nodeId}' references unknown node '${inputRef.nodeId}'.`,
                                {
                                    details: {
                                        nodeId,
                                        inputPortName: inputName,
                                        referencedNodeId: inputRef.nodeId,
                                    },
                                },
                            );

                            continue;
                        }

                        if (otherNode === null || otherNode.outputPorts === null) {
                            if (!state.has(inputRef.nodeId)) {
                                state.set(inputRef.nodeId, "visited");  // reachable, already reported
                            }

                            continue;
                        }

                        if (!otherNode.outputPorts.has(inputRef.portName)) {
                            diagnostics.error(
                                "unknown-port",
                                `Input '${inputName}' of node '${nodeId}' references unknown port '${inputRef.portName}' of node '${inputRef.nodeId}'.`,
                                {
                                    details: {
                                        nodeId,
                                        inputPortName: inputName,
                                        referencedNodeId: inputRef.nodeId,
                                        referencedPortName: inputRef.portName,
                                    },
                                },
                            );

                            continue;
                        }

                        const outputPort = otherNode.outputPorts.get(inputRef.portName);
                        const inputPort = node.inputPorts ? node.inputPorts.get(inputName) : undefined;

                        if (inputPort !== undefined && inputPort.type !== outputPort.type) {
                            diagnostics.error(
                                "port-type-mismatch",
                                `Input '${inputName}' of node '${nodeId}' expects '${inputPort.type}' ` +
                                `but '${inputRef.nodeId}.${inputRef.portName}' provides '${outputPort.type}'.`,
                                {
                                    details: {
                                        nodeId,
                                        inputPortName: inputName,
                                        referencedNodeId: inputRef.nodeId,
                                        referencedPortName: inputRef.portName,
                                        expectedType: inputPort.type,
                                        actualType: outputPort.type,
                                    },
                                },
                            );
                        }

                        visit(inputRef.nodeId);
                    }
                }

                path.pop();
                state.set(nodeId, "visited");

                if (order !== null) {
                    order.push(nodeId);
                }
            };

            visit(graphOutputRef.nodeId);

            const reachableNodeIds = new Set(state.keys());
            const unreachableNodeIds = [...nodes.keys()].filter(id => !reachableNodeIds.has(id));

            for (const nodeId of unreachableNodeIds) {
                diagnostics.warning(
                    "unreachable-node",
                    `Node '${nodeId}' is not reachable from graph.output and will not affect the compiled shader.`,
                );
            }

            return order;
        }

        /**
         * @private
         * @param {Map<string, NodeAnalysisResult | null>} nodes
         * @param {Array<string>} order
         * @param {DiagnosticBag} diagnostics
         * @returns {ControlDefinitions}
         */
        static _collectControlDefinitions(nodes, order, diagnostics) {
            const controlDefinitions = new Map();

            for (const nodeId of order) {
                const node = nodes.get(nodeId);

                if (!node || !node.controlDefinitions) {
                    continue;  // node failed analysis, already reported
                }

                const nodeControlDefinitions = node.controlDefinitions;

                for (const [nodeControlName, nodeControlDefinition] of nodeControlDefinitions.entries()) {
                    const flatName = getNodeControlName(nodeId, nodeControlName);

                    if (controlDefinitions.has(flatName)) {
                        diagnostics.error(
                            "duplicate-node-control",
                            `Duplicate node control '${flatName}'.`,
                            {
                                details: {
                                    nodeId: nodeId,
                                    flatName: flatName,
                                    localName: nodeControlName,
                                    path: ["nodes", nodeId],
                                },
                            }
                        );

                        continue;
                    }

                    const flatDefinition = $.extend(true, {}, nodeControlDefinition);

                    if (node.controlConfigs && node.controlConfigs.has(nodeControlName) && flatDefinition) {
                        const config = node.controlConfigs.get(nodeControlName);

                        flatDefinition.default = Object.assign(
                            {},
                            flatDefinition.default,
                            isPlainObject(config) ? config : { default: config },
                        );
                    }

                    controlDefinitions.set(flatName, flatDefinition);
                }
            }

            return controlDefinitions;
        }

        /**
         * @private
         * @param {Map<string, NodeAnalysisResult>} nodes
         * @param {Array<string>} order
         * @param {DiagnosticBag} diagnostics
         * @returns {SourceSlots}
         */
        static _collectSourceSlots(nodes, order, diagnostics) {
            const sourceSlots = new Map();

            for (const nodeId of order) {
                const node = nodes.get(nodeId);

                if (!node || !node.sourceSlots) {
                    continue;
                }

                const nodeSourceSlots = node.sourceSlots;

                for (const [sourceIndex, nodeSourceSlot] of nodeSourceSlots.entries()) {
                    sourceSlots.set(sourceIndex, mergeSourceSlots(sourceSlots.get(sourceIndex), nodeSourceSlot));
                }
            }

            return sourceSlots;
        }

        /**
         * @private
         * @param {OpenSeadragon.FlexRenderer.ShaderLayer} owner
         * @param {OpenSeadragon.FlexRenderer.WebGLImplementation} backend
         * @returns {ShaderNodeGraphCompileResult}
         */
        _compile(owner, backend) {
            /**
             * @type {Array<string>}
             */
            const definitions = [];

            /**
             * @type {Array<string>}
             */
            const statements = [];

            const compiledOutputs = new Map();

            for (const nodeId of this._order) {
                const node = this._nodes.get(nodeId);

                const context = new ShaderNodeCompileContext(owner, backend, compiledOutputs);
                const compiled = node.compile(context);

                if (compiled.definitions) {
                    definitions.push(`// BEGIN definitions for node ${nodeId}`);

                    for (const definition of compiled.definitions) {
                        definitions.push(definition.trim());
                    }

                    definitions.push(`// END definitions for node ${nodeId}`);
                }

                if (compiled.statements) {
                    statements.push(`// BEGIN statements for node ${nodeId}`);

                    for (const statement of compiled.statements) {
                        statements.push(statement.trim());
                    }

                    statements.push(`// END statements for node ${nodeId}`);
                }

                // throw if the compiled outputs do not match the output ports
                for (const [outputPortName, outputPort] of node.outputPorts.entries()) {
                    const output = compiled.outputs.get(outputPortName);

                    if (output === undefined) {
                        throw new Error(`Node '${nodeId}' did not compile its declared output '${outputPortName}'.`);
                    }

                    if (output.type === undefined || output.expression === undefined) {
                        throw new Error(`Node '${nodeId}' compiled output '${outputPortName}' without a type or expression.`);
                    }

                    if (output.type !== outputPort.type) {
                        throw new Error(
                            `Node '${nodeId}' output '${outputPortName}' is declared as '${outputPort.type}' ` +
                            `but compiled as '${output.type}'.`
                        );
                    }
                }

                for (const outputPortName of compiled.outputs.keys()) {
                    const outputPort = node.outputPorts.get(outputPortName);

                    if (outputPort === undefined) {
                        $.console.warn(`Node '${nodeId}' compiled undeclared output '${outputPortName}'; it is ignored.`);
                    }
                }

                compiledOutputs.set(nodeId, compiled.outputs);
            }

            const graphOutputRef = this._graphOutputRef;

            const graphOutputSourceNodeOutputs = compiledOutputs.get(graphOutputRef.nodeId);

            if (graphOutputSourceNodeOutputs === undefined) {
                throw new Error(`Graph output node '${graphOutputRef.nodeId}' was not compiled.`);
            }

            const graphOutput = graphOutputSourceNodeOutputs.get(graphOutputRef.portName);

            if (graphOutput === undefined) {
                throw new Error(`Graph output '${graphOutputRef.nodeId}.${graphOutputRef.portName}' was not compiled.`);
            }

            // validateType(graphOutput.type, "graph.output");

            return {
                definitions: definitions,
                statements: statements,
                output: graphOutput,
            };
        }
    }

    $.FlexRenderer.ShaderNodeGraph = ShaderNodeGraph;


    /**
     * @typedef {object} ShaderModuleGraphConfigTemplate
     */

    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry = class ShaderNodeGraphConfigTemplateRegistry {
        /**
         * Registers a shader node graph config template.
         *
         * The template is stored as a copy and is not analyzed here: it may reference
         * node types that are registered later.
         *
         * @param {string} key - String key to register the template under.
         * @param {ShaderModuleGraphConfigTemplate} template - Template to be registered.
         * @param {object} [options]
         * @param {boolean} [options.log=true] - Whether diagnostics should be logged.
         * @returns {{registered: boolean, diagnostics: DiagnosticBag}} `registered` is `true` if the template was stored.
         */
        static register(key, template, { log = true } = {}) {
            const diagnostics = new DiagnosticBag();
            let registered = false;

            if (typeof key !== "string" || key.length === 0) {
                diagnostics.error(
                    "template-key-invalid",
                    `{key} must be a non-empty string.`,
                );
            } else if (!isPlainObject(template)) {
                diagnostics.error(
                    "template-invalid-type",
                    `Template '${key}' must be a plain object.`,
                    {
                        details: {
                            key: key,
                        },
                    },
                );
            } else {
                if (this._templates.has(key)) {
                    diagnostics.warning(
                        "duplicate-template-key",
                        `Template '${key}' is already registered and will be overwritten.`,
                        {
                            details: {
                                key: key,
                            },
                        },
                    );
                }

                this._templates.set(key, structuredClone(template));
                registered = true;
            }

            if (log) {
                logDiagnostics(diagnostics);
            }

            return {
                registered: registered,
                diagnostics: diagnostics,
            };
        }

        /**
         * Returns a registered shader module graph config template by its key.
         *
         * @param {string} key - String key of the desired template.
         * @returns {ShaderModuleGraphConfigTemplate | undefined}
         */
        static get(key) {
            return structuredClone(this._templates.get(key));
        }

        /**
         * Returns an array of all registered shader module graph config template keys.
         *
         * @returns {Array<string>}
         */
        static availableKeys() {
            return Array.from(this._templates.keys());
        }

        /**
         * Returns an array of all registered shader module graph config templates.
         *
         * @returns {Array<ShaderModuleGraphConfigTemplate>}
         */
        static availableTemplates() {
            return Array.from(this._templates.values());
        }
    };

    $.FlexRenderer.ShaderNodeGraphConfigTemplateRegistry._templates = new Map([
        ["identity", {
            nodes: {
                src: {
                    type: "sample",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [0, 1, 2, 3],
                        mode: 0,
                    },
                },
            },
            output: "src.value",
        }],
        ["negative", {
            nodes: {
                src: {
                    type: "sample",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [0, 1, 2],
                        mode: 0,
                    },
                },
                invert: {
                    type: "invert",
                    params: {
                        channelCount: 3,
                    },
                    inputs: {
                        value: "src.value",
                    }
                }
            },
            output: "invert.inverted",
        }],
        ["gamma", {
            nodes: {
                src: {
                    type: "sample",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [0, 1, 2],
                        mode: 0,
                    },
                },
                gamma: {
                    type: "gamma",
                    params: {
                        channelCount: 3,
                    },
                    inputs: {
                        value: "src.value",
                    }
                }
            },
            output: "gamma.adjusted",
        }],
        ["heatmap", {
            nodes: {
                src: {
                    type: "sample",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [0],
                        mode: 0,
                    },
                },
                heatmap: {
                    type: "heatmap",
                    inputs: {
                        value: "src.value",
                    }
                }
            },
            output: "heatmap.color",
        }],
        ["sobel", {
            nodes: {
                src_rgb: {  // eslint-disable-line camelcase
                    type: "sample",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [0, 1, 2],
                        mode: 1,
                    },
                },
                src_a: {  // eslint-disable-line camelcase
                    type: "sample",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [3],
                        mode: 0,
                    },
                },
                sobel_gradient: {  // eslint-disable-line camelcase
                    type: "sobel-gradient",
                    params: {
                        channelCount: 3,
                    },
                    inputs: {
                        top_left: "src_rgb.top_left",  // eslint-disable-line camelcase
                        top: "src_rgb.top",
                        top_right: "src_rgb.top_right",  // eslint-disable-line camelcase
                        left: "src_rgb.left",
                        center: "src_rgb.center",
                        right: "src_rgb.right",
                        bottom_left: "src_rgb.bottom_left",  // eslint-disable-line camelcase
                        bottom: "src_rgb.bottom",
                        bottom_right: "src_rgb.bottom_right",  // eslint-disable-line camelcase
                    },
                },
                gradient_magnitude: {  // eslint-disable-line camelcase
                    type: "gradient-magnitude",
                    params: {
                        channelCount: 3,
                    },
                    inputs: {
                        gx: "sobel_gradient.gx",
                        gy: "sobel_gradient.gy",
                    },
                },
                colorize: {
                    type: "colorize",
                    params: {
                        grayscale: true,
                    },
                    inputs: {
                        value: "gradient_magnitude.magnitude",
                        alpha: "src_a.value",
                    },
                }
            },
            output: "colorize.color",
        }],
    ]);

})(OpenSeadragon);
