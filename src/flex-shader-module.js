(function($) {

    /**
     * @typedef {object} BooleanParamSchema
     * @property {string} [title] - Optional title for this parameter.
     * @property {string} [description] - Optional description for this parameter.
     * @property {"boolean"} type - Value type of this parameter.
     * @property {boolean} [default] - Optional default value for this parameter. Must be valid against the schema.
     */

    /**
     * @typedef {object} IntegerParamSchema
     * @property {string} [title] - Optional title for this parameter.
     * @property {string} [description] - Optional description for this parameter.
     * @property {"integer"} type - Value type of this parameter.
     * @property {number} [minimum] - Optional minimum value for this parameter. Must be an integer.
     * @property {number} [maximum] - Optional maximum value for this parameter. Must be an integer.
     * @property {number} [default] - Optional default value for this parameter. Must be an integer. Must be valid against the schema.
     */

    /**
     * @typedef {object} NumericParamSchema
     * @property {string} [title] - Optional title for this parameter.
     * @property {string} [description] - Optional description for this parameter.
     * @property {"number"} type - Value type of this parameter.
     * @property {number} [minimum] - Optional minimum value for this parameter.
     * @property {number} [maximum] - Optional maximum value for this parameter.
     * @property {number} [default] - Optional default value for this parameter. Must be valid against the schema.
     */

    /**
     * @typedef {object} StringParamSchema
     * @property {string} [title] - Optional title for this parameter.
     * @property {string} [description] - Optional description for this parameter.
     * @property {"string"} type - Value type of this parameter.
     * @property {number} [minLength] - Optional minimum string length for this parameter. Must be a non-negative integer.
     * @property {number} [maxLength] - Optional maximum string length for this parameter. Must be a non-negative integer.
     * @property {string} [default] - Optional default value for this parameter. Must be valid against the schema.
     */

    /**
     * @typedef {object} ArrayParamSchema
     * @property {string} [title] - Optional title for this parameter.
     * @property {string} [description] - Optional description for this parameter.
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
     * @typedef {object} ControlConfigSchema
     */

    /**
     * Value type supported by the ShaderModule graph validator.
     *
     * @typedef {"bool" | "int" | "float" | "vec2" | "vec3" | "vec4"} PortValueType
     */

    /**
     * Port declared by a ShaderModule.
     *
     * @typedef {object} Port
     * @property {PortValueType} type - Value type carried by the port.
     * @property {string} [description] - Optional human-readable port description.
     */

    /**
     * Source requirement declared by a ShaderModule.
     *
     * @typedef {object} SourceRequirement
     * @property {number} index - Source slot index in the owning ShaderLayer.
     * @property {number[]} [sampledChannels] - Zero-based logical channel indexes sampled from the source.
     * @property {number} [requiredChannelCount=0] - Minimum logical channel count required by sampledChannels.
     * @property {function(number): boolean} acceptsChannelCount - Predicate that accepts compatible source channel counts.
     * @property {string} description - Human-readable source requirement description.
     */

    /**
     * Compiled output emitted by ShaderModule#compile.
     *
     * @typedef {object} ShaderModuleOutput
     * @property {PortValueType} type - Compiled output value type.
     * @property {string} expr - Expression (GLSL) which resolves to the output value.
     */

    /**
     * Result returned by ShaderModule#compile.
     *
     * @typedef {object} ShaderModuleCompileResult
     * @property {string} statements - Statements (GLSL) emitted into the generated function body.
     * @property {Object<string, ShaderModuleOutput>} outputs - Compiled outputs keyed by port name.
     */

    /**
     * Documentation-only input port descriptor declared by static inputs().
     *
     * This descriptor is used by ShaderConfigurator for generated documentation,
     * schema metadata, and module palettes. It may describe multiple possible
     * input types because static module metadata cannot see node-local params.
     *
     * Runtime graph analysis and graph building must use getInputDefinitions()
     * on a configured module instance instead.
     *
     * @typedef {object} ShaderModuleStaticInputPortDescriptor
     * @property {PortValueType[]} type - Possible value types carried by the output port.
     * @property {boolean} [required=false] - Whether an input edge is required.
     * @property {*} [default] - Optional default value or fallback descriptor.
     * @property {string} [description] - Human-readable port description.
     */

    /**
     * Documentation-only output port descriptor declared by static outputs().
     *
     * This descriptor is used by ShaderConfigurator for generated documentation,
     * schema metadata, and module palettes. It may describe multiple possible
     * output types because static module metadata cannot see node-local params.
     *
     * Runtime graph analysis and graph building must use getOutputDefinitions()
     * on a configured module instance instead.
     *
     * @typedef {object} ShaderModuleStaticOutputPortDescriptor
     * @property {PortValueType[]} type - Possible value types carried by the output port.
     * @property {string} [description] - Human-readable port description.
     */

    /**
     * Construction options passed to a ShaderModule node instance.
     *
     * Runtime ShaderModule construction is intentionally permissive for minor node
     * config shape issues. Malformed config.params and config.inputs may be passed
     * through as-is or fall back through the module constructor's defaulting behavior.
     * Editor-facing callers should use ShaderModuleGraphAnalyzer.analyze(...) before
     * committing draft graph configs when they need structured diagnostics for
     * malformed params, malformed inputs, or unknown input keys.
     *
     * @typedef {object} ShaderModuleOptions

     * @property {ShaderLayer} owner - Owning ShaderLayer.
     * @property {object} config - Raw graph node config.
     * @property {object} [config.params] - Instance-level parameter values. ShaderModuleGraphAnalyzer reports malformed values; runtime building remains permissive.
     * @property {object} [config.controls] - Instance-level control configs.
     * @property {object} [config.inputs] - Instance-level input references. ShaderModuleGraphAnalyzer reports malformed values and unknown keys; runtime building remains permissive.
     */

    const isPlainObject = $.FlexRenderer.isPlainObject;

    const hasErrorDiagnostics = $.FlexRenderer.hasErrorDiagnostics;
    const logDiagnostics = $.FlexRenderer.logDiagnostics;

    const VALID_PARAM_TYPES = new Set([
        "boolean",
        "integer",
        "number",
        "string",
        "array",
    ]);

    const VALID_PORT_TYPES = new Set([
        "bool",
        "int",
        "float",
        "vec2",
        "vec3",
        "vec4"
    ]);

    /**
     * Abstract base for typed shader modules.
     *
     * A ShaderModule is a graph node, not a renderable ShaderLayer. Concrete modules
     * declare typed ports, optional UI controls, optional helper definitions,
     * and compile-time emission logic.
     *
     * This class is not meant to be instantiated directly. Register concrete module
     * classes through ShaderModuleRegistry.register(...). Concrete modules may
     * extend this class or provide the same static and instance contract expected by
     * ShaderModuleRegistry, ShaderModuleGraphAnalyzer, ShaderModuleGraphBuilder, and
     * the runtime ShaderModuleGraph compiler.
     *
     * Required overrides:
     * - type()
     * - compile(context)
     *
     * Recommended overrides:
     * - inputs()
     * - outputs()
     * - docs()
     *
     * Optional overrides:
     * - name()
     * - description()
     * - getSourceRequirements()
     * - getFragmentShaderDefinition()
     *
     *
     * @abstract
     */
    class ShaderModule {
        /**
         * Create a module node instance.
         *
         * @param {string} nodeId - Validated node ID from the graph configuration.
         * @param {string} uid - Stable GLSL-safe module UID.
         * @param {Object<string, *>} params - Validated module parameters from the graph configuration.
         * @param {Object<string, *>} controlConfigs - Validated control configs from the graph configuration.
         * @param {Map<string, PortRef>} inputRefs - Validated input references.
         */
        constructor(nodeId, uid, params, controlConfigs, inputRefs) {
            this._id = nodeId;
            this._uid = uid;
            this._params = params;
            this._controlConfigs = controlConfigs;
            this._inputRefs = inputRefs;
        }

        /**
         * Registered module type.
         *
         * Override: REQUIRED.
         *
         * The returned value is the stable public identifier used in graph node configs.
         * It must be unique among registered ShaderModules.
         *
         * @abstract
         * @returns {string} Unique registered module type.
         * @throws {Error} Thrown by the base implementation.
         */
        static type() {
            throw new Error("ShaderModule::type must be implemented.");
        }

        /**
         * Human-readable module name.
         *
         * Override: OPTIONAL.
         *
         * Used by documentation, schema tooling, and visual-editor module palettes.
         * When omitted, the registered module type is used as the display name.
         *
         * @returns {string} Human-readable module name.
         */
        static name() {
            return this.type();
        }

        /**
         * Human-readable module description.
         *
         * Override: RECOMMENDED.
         *
         * Used by documentation and visual-editor module palettes to explain what the
         * module does.
         *
         * @returns {string} Module description.
         */
        static description() {
            return "";
        }

        /**
         * Machine-readable module documentation.
         *
         * Override: RECOMMENDED.
         *
         * The returned object should be JSON-compatible. ShaderConfigurator may use it
         * to expose richer documentation than name, description, ports, and controls
         * provide.
         *
         * @returns {?object} Documentation descriptor, or null when the module has no extra docs.
         */
        static docs() {
            return null;
        }

        /**
         * Schemas describing the expected shapes of the parameters provided in the configuration.
         *
         * Override REQUIRED for module types which expect parameters in their configuration.
         *
         * @returns {Object<string, ParamSchema>} Parameter schemas keyed by parameter name.
         */
        static paramSchemas() {
            return {};
        }

        /**
         * Default parameter values parsed from `paramSchemas()`.
         *
         * Helper static method. Do NOT override.
         *
         * Does not validate the default values against the schemas.
         *
         * TODO: Cache somehow?
         *
         * @returns {Object<string, *>} Default parameter values keyed by parameter name.
         */
        static defaultParams() {
            const paramSchemas = this.paramSchemas();

            const defaultParams = {};

            for (const paramName of Object.keys(paramSchemas)) {
                const paramSchema = paramSchemas[paramName];
                defaultParams[paramName] = $.FlexRenderer.cloneJsonValue(paramSchema.default);
            }

            return defaultParams;
        }

        /**
         * Schemas describing the expected shapes of the control configurations provided in the configuration.
         *
         * TODO: Validate on registration.
         *
         * @returns {Object<string, ControlConfigSchema | false>} Control configuration schemas keyed by control name.
         */
        static controlConfigSchemas() {
            return {};
        }

        /**
         * Module-local UI control definitions.
         *
         * Override: OPTIONAL.
         *
         * Use this for node parameters that should become renderer UI controls and GLSL
         * uniforms. ShaderModuleGraphAnalyzer and ShaderModuleGraphBuilder flatten these
         * controls onto the owning ModularShaderLayer using deterministic names.
         *
         * @type {Object<string, object>}
         */
        static defaultControlConfigs() {
            const controlConfigSchemas = this.controlConfigSchemas();

            const defaultControlConfigs = {};

            for (const controlName of Object.keys(controlConfigSchemas)) {
                const controlConfigSchema = controlConfigSchemas[controlName];

                if (controlConfigSchema === false) {
                    continue;
                }

                defaultControlConfigs[controlName] = $.FlexRenderer.cloneJsonValue(controlConfigSchema.default);
            }

            return defaultControlConfigs;
        }

        /**
         * Resolves input port declarations based on supplied parameters.
         *
         * Override REQUIRED for modules that consume values from other modules.
         *
         * ShaderConfigurator uses these declarations for generated documentation,
         * schema output, and module palettes.
         *
         * TODO: Return structured diagnostic data on invalid parameters.
         *
         * @param {object} [params={}] - Raw object containing module instance parameters.
         * @returns {Object<string, Port>} Input port declarations keyed by port name.
         */
        static resolveInputPorts(params = {}) {
            return {};
        }

        /**
         * Resolves output port declarations based on supplied parameters.
         *
         * Override REQUIRED for modules that produce values for other modules.
         *
         * ShaderConfigurator uses these declarations for generated documentation,
         * schema output, and module palettes.
         *
         * @param {object} [params={}] - Raw object containing module instance parameters.
         * @returns {Object<string, Port>} Output port declarations keyed by port name.
         */
        static resolveOutputPorts(params = {}) {
            return {};
        }

        /**
         * @param {object} [params={}] - Raw object containing module instance parameters.
         * @returns {Array<SourceRequirement>} Array of source requirements.
         */
        static resolveSourceRequirements(params = {}) {
            return [];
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
         * Stable GLSL-safe module UID.
         *
         * @type {string}
         */
        get uid() {
            return this._uid;
        }

        /**
         * Validated module parameters from the graph configuration.
         *
         * @type {Object<string, *>}
         */
        get params() {
            return this._params;
        }

        /**
         * Validated control configs from the graph configuration.
         *
         * @returns {object}
         */
        get controlConfigs() {
            return this._controlConfigs;
        }

        /**
         * Validated input references.
         *
         * @type {Map<string, PortRef>}
         */
        get inputRefs() {
            return this._inputRefs;
        }

        /**
         * Return the owning ShaderLayer's flat control name for a module-local control.
         *
         * Override: INFRASTRUCTURE. Do not override in normal modules.
         *
         * Module authors may call this when they need the generated control key, but
         * should usually use control(localName) instead.
         *
         * @param {string} localName - Module-local control name.
         * @returns {string} GLSL-safe flat control name owned by the parent ShaderLayer.
         */
        getControlName(localName) {
            return $.FlexRenderer.sanitizeKey(`m_${this.id}_${localName}`);
        }

        /**
         * Return an instantiated UI control from the owning ShaderLayer.
         *
         * Override: INFRASTRUCTURE. Do not override in normal modules.
         *
         * Call this from compile(context) when generating GLSL that depends on a
         * module-local UI control.
         *
         * @param {string} localName - Module-local control name.
         * @returns {*} Instantiated UI control owned by the parent ShaderLayer.
         */
        getControl(localName) {
            return this.owner[this.getControlName(localName)];
        }

        /**
         * Instance-level input port declarations.
         *
         * Helper method. Do NOT override.
         *
         * @returns {Map<string, Port>} Input port declarations keyed by port name.
         */
        getInputPorts() {
            return this.constructor.resolveInputPorts(this.params);
        }

        /**
         * Instance-level output port declarations.
         *
         * Helper method. Do NOT override.
         *
         * @returns {Map<string, Port>} Output port declarations keyed by port name.
         */
        getOutputPorts() {
            return this.constructor.resolveOutputPorts(this.params);
        }

        /**
         * Return source requirements introduced by this module.
         *
         * Override: OPTIONAL.
         *
         * Override this when the module samples one or more source textures from the
         * owning ShaderLayer. ModularShaderLayer aggregates these requirements into its
         * dynamic source definitions before source/channel setup.
         *
         * @returns {Array<SourceRequirement>} Source requirements introduced by this module.
         */
        getSourceRequirements() {
            return this.constructor.resolveSourceRequirements(this.params);
        }

        /**
         * Return extra GLSL definitions emitted outside the generated function body.
         *
         * Override: OPTIONAL.
         *
         * Use this for helper functions, constants, structs, or shared GLSL declarations
         * required by compile(context). Emitted symbol names must avoid collisions with
         * other modules; include this.uid when practical.
         *
         * @returns {string} GLSL definitions, or an empty string.
         */
        getFragmentShaderDefinition() {
            return "";
        }

        /**
         * Compile this module into GLSL statements and typed output expressions.
         *
         * Override: REQUIRED.
         *
         * The runtime ShaderModuleGraph compiler calls this after ShaderModuleGraphBuilder
         * validates and resolves the node's input edges. The returned outputs object must
         * contain every port declared by getOutputDefinitions(), and each compiled output
         * type must match its declared GLSL type.
         *
         * Use context.input(name[, fallback]) to read a connected input expression.
         * Use context.output(name, type) to allocate a deterministic GLSL variable name
         * for an output. Source-sampling modules should use context.sampleSourceChannel(...)
         * or context.sampleSourceChannels(...) instead of legacy ShaderLayer.sampleChannel(...).
         *
         * @abstract
         * @param {ShaderModuleCompileContext} context - Per-node compile context.
         * @returns {ShaderModuleCompileResult} GLSL statements and typed output expressions.
         * @throws {Error} Thrown by the base implementation.
         */
        compile(context) {
            throw new Error("ShaderModule::compile must be implemented.");
        }

        /**
         * Validates a param schemas object.
         *
         * Helper static method. Do NOT override.
         *
         * @param {*} raw - Raw param schemas object to validate.
         * @param {string} [root="paramSchemas"] - Optional name for the param schemas object.
         * @returns {Array<Diagnostic>}
         */
        static validateParamSchemas(raw, root = "paramSchemas") {
            if (!isPlainObject(raw)) {
                return [{
                    severity: "error",
                    code: "invalid-type",
                    message: `{${root}} must be a plain object.`,
                }];
            }

            const diagnostics = [];

            for (const [paramId, rawParamSchema] of Object.entries(raw)) {
                diagnostics.push(...ShaderModule._validateParamSchema(rawParamSchema, paramId, root));
            }

            return diagnostics;
        }

        /**
         * Validates a params object against param schemas.
         *
         * Helper static method. Do NOT override.
         *
         * @param {*} raw - Raw params object to validate.
         * @param {Object<string, ParamSchema>} paramSchemas - Param schemas to validate against keyed by param name. Assumes the param schemas are valid.
         * @param {string} [root="params"] - Optional name for the root object.
         * @returns {Array<Diagnostic>} Array of validation diagnostics.
         */
        static validateParams(raw, paramSchemas, root = "params") {
            if (!isPlainObject(raw)) {
                return [{
                    severity: "error",
                    code: "invalid-type",
                    message: `{${root}} must be a plain object.`,
                }];
            }

            const diagnostics = [];

            for (const [paramId, paramSchema] of Object.entries(paramSchemas)) {
                const rawValue = Object.hasOwn(raw, paramId) ? raw[paramId] : undefined;

                if (rawValue === undefined) {
                    if (paramSchema.default === undefined) {
                        diagnostics.push({
                            severity: "error",
                            code: "missing-param",
                            message: `{${root}.${paramId}} is required.`,
                            details: {
                                paramId: paramId
                            },
                        });
                    }

                    continue;
                }

                diagnostics.push(...ShaderModule._validateParam(rawValue, paramSchema, paramId, root));
            }

            for (const rawParamId of Object.keys(raw)) {
                if (!Object.hasOwn(paramSchemas, rawParamId)) {
                    diagnostics.push({
                        severity: "warning",
                        code: "unknown-param",
                        message: `{${root}.${rawParamId}} is not a known parameter.`,
                        details: {
                            paramId: rawParamId
                        },
                    });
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

            switch (type) {
                case "boolean": {
                    if (raw.default !== undefined) {
                        const defaultValueDiagnostics = ShaderModule._validateParam(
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
                        const defaultValueDiagnostics = ShaderModule._validateParam(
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
                        const defaultValueDiagnostics = ShaderModule._validateParam(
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
                        const defaultValueDiagnostics = ShaderModule._validateParam(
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
                        const itemSchemaDiagnostics = ShaderModule._validateParamSchema(
                            raw.itemSchema,
                            paramId,
                            root,
                            `${target}.itemSchema`,
                        );

                        if (!hasErrorDiagnostics(itemSchemaDiagnostics)) {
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
                        const defaultValueDiagnostics = ShaderModule._validateParam(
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
                        code: "invalid-valid",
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
                        const result = ShaderModule._validateParam(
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

    $.FlexRenderer.ShaderModule = ShaderModule;

    /**
     * A registry for ShaderModule classes.
     *
     * @memberof OpenSeadragon.FlexRenderer
     */
    class ShaderModuleRegistry {
        /**
         * Helper to keep the name in logs consistent.
         *
         * @type {string}
         */
        static get nameForLogs() {
            return "ShaderModuleRegistry";
        }

        /**
         * Whether this registry currently accepts new ShaderModule registrations.
         *
         * @type {boolean}
         */
        static get acceptsRegistrations() {
            return this._acceptsRegistrations;
        }

        /**
         * Set whether this registry accepts new ShaderModule registrations.
         *
         * @param {boolean} accepts - Whether new ShaderModule registrations are accepted.
         */
        static set acceptsRegistrations(accepts) {
            if (typeof accepts !== "boolean") {
                $.console.warn("accepts must be a boolean.");
            }

            this._acceptsRegistrations = accepts;
        }

        /**
         * Registers a ShaderModule.
         *
         * @param {typeof ShaderModule} ShaderModuleClass - The ShaderModule to be registered.
         * @returns {void}
         */
        static register(ShaderModuleClass) {
            if (!this._acceptsRegistrations) {
                $.console.warn(`[${ShaderModuleRegistry.nameForLogs}] ShaderModuleRegistry is set to not accept new ShaderModule registrations!`);
                return;
            }

            const type = this._validateShaderModuleClass(ShaderModuleClass);

            if (type === null) {
                return;
            }

            if (this._modules[type]) {
                $.console.warn(`ShaderModule '${type}' already registered, overwriting!`);
            }

            this._modules[type] = ShaderModuleClass;
        }

        /**
         * Returns a registered ShaderModule by its type.
         *
         * @param {string} type - The output of type() of the desired ShaderModule.
         * @returns {typeof ShaderModule | undefined}
         */
        static get(type) {
            return this._modules[type];
        }

        /**
         * Returns all registered ShaderModule types.
         *
         * @returns {string[]}
         */
        static availableTypes() {
            return Object.keys(this._modules);
        }

        /**
         * Returns all registered ShaderModule classes.
         *
         * @returns {(typeof ShaderModule)[]}
         */
        static availableShaderModules() {
            return Object.values(this._modules);
        }

        /**
         * @private
         * @param {typeof ShaderModule} ShaderModuleClass
         * @returns {string | null} Type string returned by ShaderModuleClass on successful validation, null otherwise.
         */
        static _validateShaderModuleClass(ShaderModuleClass) {
            if (typeof ShaderModuleClass !== "function" || !(ShaderModuleClass.prototype instanceof ShaderModule)) {
                $.console.error(`[${ShaderModuleRegistry.nameForLogs}] {ShaderModuleClass} must be a class extending ShaderModule.`);
                return null;
            }

            if (ShaderModuleClass.type === ShaderModule.type) {
                $.console.error(`[${ShaderModuleRegistry.nameForLogs}] {ShaderModuleClass} must override the static {type()} method.`);
                return null;
            }

            let type;

            try {
                type = ShaderModuleClass.type();
            } catch (e) {
                $.console.error(`[${ShaderModuleRegistry.nameForLogs}] {ShaderModuleClass.type()} threw an error:`, e);
                return null;
            }

            if (typeof type !== "string" || type.length === 0) {
                $.console.error(`[${ShaderModuleRegistry.nameForLogs}] {ShaderModuleClass.type()} must return a non-empty string.`);
                return null;
            }

            let paramSchemas;

            try {
                paramSchemas = ShaderModuleClass.paramSchemas();
            } catch (e) {
                $.console.error(`[${ShaderModuleRegistry.nameForLogs}] {ShaderModuleClass.paramSchemas()} - '${type}' - threw an error:`, e);
                return null;
            }

            const paramSchemasDiagnostics = ShaderModule.validateParamSchemas(paramSchemas);

            logDiagnostics(paramSchemasDiagnostics, ShaderModuleRegistry.nameForLogs, `{ShaderModuleClass.paramSchemas()} - '${type}' - validation`);

            if (hasErrorDiagnostics(paramSchemasDiagnostics)) {
                return null;
            }

            return type;
        }
    }

    /**
     * Whether the registry allows new ShaderModule registrations.
     *
     * @private
     * @type {boolean}
     */
    ShaderModuleRegistry._acceptsRegistrations = true;

    /**
     * Registered ShaderModules keyed by their type() output, { ShaderModule.type(): ShaderModule }.
     *
     * @private
     * @type {Record<string, (typeof ShaderModule)>}
     */
    ShaderModuleRegistry._modules = {};

    $.FlexRenderer.ShaderModuleRegistry = ShaderModuleRegistry;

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

        console.log(match);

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
     * Validate that a value type is supported by the module graph compiler.
     *
     * @param {string} type - Candidate value type.
     * @param {string} label - Human-readable label used in thrown errors.
     * @returns {void}
     * @throws {Error} Thrown when type is not supported.
     */
    function validateType(type, label) {
        if (!VALID_PORT_TYPES.has(type)) {
            throw new Error(`${this.errorPrefix()}: ${label} has unsupported value type '${type}'.`);
        }
    }

    /**
     * Compile-time helper passed to ShaderModule#compile.
     *
     * The context exposes resolved input expressions and stable output variable
     * allocation for one module node.
     *
     * @private
     */
    class ShaderModuleCompileContext {
        /**
         * Create a compile context for one module node.
         *
         * @param {ShaderModuleGraph} graph - Graph being compiled.
         * @param {ShaderModule} node - Module node being compiled.
         * @param {Object<string, ShaderModuleOutput>} resolvedInputs - Resolved inputs keyed by input port name.
         */
        constructor(graph, node, resolvedInputs) {
            /**
             * Graph being compiled.
             *
             * @private
             * @type {ShaderModuleGraph}
             */
            this.graph = graph;

            /**
             * Module node being compiled.
             *
             * @private
             * @type {ShaderModule}
             */
            this.node = node;

            /**
             * Resolved inputs keyed by input port name.
             *
             * @private
             * @type {Object<string, ShaderModuleOutput>}
             */
            this.resolvedInputs = resolvedInputs || {};
        }

        /**
         * Return a GLSL expression for one input port.
         *
         * @param {string} name - Input port name.
         * @param {string|undefined} [fallback] - Fallback expression used when the input is not connected.
         * @returns {string} GLSL expression for the input.
         * @throws {Error} Thrown when the input is missing and no fallback was provided.
         */
        input(name, fallback = undefined) {
            const value = this.resolvedInputs[name];

            if (value && value.expr) {
                return value.expr;
            }

            if (fallback !== undefined) {
                return fallback;
            }

            throw new Error(`${this.graph.errorPrefix()}: node '${this.node.id}' missing compiled input '${name}'.`);
        }

        /**
         * Return a stable GLSL variable name for one output port.
         *
         * @param {string} name - Output port name.
         * @param {PortValueType} type - Output type.
         * @returns {string} Stable GLSL-safe variable name.
         * @throws {Error} Thrown when type is not supported by the graph validator.
         */
        output(name, type) {
            validateType(type, `node '${this.node.id}' output '${name}'`);
            return $.FlexRenderer.sanitizeKey(`${this.graph.owner.uid}_${this.node.id}_output_${name}`);
        }

        /**
         * Return a GLSL expression that samples one channel from one source slot by numeric index.
         *
         * This bypasses legacy use_channel/use_channel_base swizzle handling and samples
         * the channel index directly. It is intended for modular graph
         * source-sampling nodes and custom ShaderLayers that address arbitrary-channel
         * sources numerically.
         *
         * @param {number | string} sourceIndex - Source slot index or GLSL int expression.
         * @param {number | string} channelIndex - Source channel index or GLSL int expression.
         * @param {string} [textureCoords="v_texture_coords"] - GLSL vec2 expression used as texture coordinates.
         * @returns {string} GLSL expression returning float.
         * @throws {Error} Thrown when a static index is invalid.
         */
        sampleSourceChannel(sourceIndex, channelIndex, textureCoords = "v_texture_coords") {
            const indexExpr = (value, label) => {
                if (typeof value === "string") {
                    return value;
                }

                const index = Number.parseInt(value, 10);
                if (!Number.isInteger(index) || index < 0) {
                    throw new Error(`${this.constructor.name}::sampleSourceChannel: ${label} must be a non-negative integer or GLSL expression.`);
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
         * @param {number | string} sourceIndex - Source slot index or GLSL int expression.
         * @param {Array<number | string>} channelIndexes - Source channel indexes.
         * @param {string} [textureCoords="v_texture_coords"] - GLSL vec2 expression used as texture coordinates.
         * @returns {string} GLSL expression returning float, vec2, vec3, or vec4.
         * @throws {Error} Thrown when channelIndexes has an unsupported shape.
         */
        sampleSourceChannels(sourceIndex, channelIndexes, textureCoords = "v_texture_coords") {
            const indexes = Array.isArray(channelIndexes) && channelIndexes.length ? channelIndexes : [0];

            if (indexes.length > 4) {
                throw new Error(`${this.constructor.name}::sampleSourceChannels: at most four channels can be sampled into one GLSL value.`);
            }

            const samples = indexes.map(channelIndex =>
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
        getSourceDimensions(sourceIndex = 0) {
            return this.node.owner.getTextureSize(sourceIndex);
        }
    }

    /**
     * Node-local parameter values for one ShaderModule graph node.
     *
     * The shape is module-specific. Graph analysis and runtime building do not interpret
     * these keys as graph structure; they pass the object to the module instance as
     * ShaderModule#params. Concrete modules may use this object for two kinds of values:
     *
     * - static compile-time parameters, such as sourceIndex, channelIndex, channelIndexes, or mode names;
     * - initial values for module-local UI controls declared through ShaderModule.defaultControlConfigs, such as threshold or color.
     *
     * Values should be JSON-compatible because graph configs are intended to be
     * stored, exported, edited, and reloaded.
     *
     * Example for sample-source-channel:
     * {
     *     sourceIndex: 0,
     *     channelIndex: 0
     * }
     *
     * Example for sample-source-channels:
     * {
     *     sourceIndex: 0,
     *     channelIndexes: [0, 1, 2]
     * }
     *
     * Example for threshold-mask:
     * {
     *     threshold: 0.5
     * }
     *
     * Example for colorize:
     * {
     *     color: "#fff700"
     * }
     *
     * @typedef {Object<string, *>} ShaderModuleNodeParams
     */

    /**
     * Raw config for one ShaderModule graph node.
     *
     * ShaderModuleGraphAnalyzer.analyze(...) treats this shape as editor-facing schema
     * and reports malformed inputs, malformed params, and unknown input keys as
     * structured diagnostics. Runtime building is more permissive: only reachable
     * nodes are instantiated and unknown extra input keys are ignored because only
     * declared input ports are followed.
     *
     * @typedef {object} ShaderModuleGraphNodeConfig
     * @property {string} type - Registered ShaderModule type.
     * @property {Object<string, string>} [inputs] - Input edge references keyed by input port name.
     * Analyzer diagnostics require this to be an object map; runtime building ignores unknown keys.
     * @property {ShaderModuleNodeParams} [params] - Node-local parameter and control values.
     * Analyzer diagnostics require this to be an object; runtime building remains permissive.
     */

    /**
     * JSON-compatible descriptor for one analyzed graph node.
     *
     * This is the editor/debug representation used by ShaderModuleGraphAnalysisResult.
     * It intentionally does not expose the live ShaderModule instance, owner reference,
     * methods, controls, or renderer state.
     *
     * @typedef {object} ShaderModuleGraphNodeDescriptor
     * @property {string} id - Graph node id.
     * @property {string} type - Registered ShaderModule type from the node config.
     * @property {Object<string, string>} inputs - JSON-compatible input reference map.
     * @property {ShaderModuleNodeParams} params - JSON-compatible node-local params object.
     */

    /**
     * Raw config for a ShaderModule DAG.
     *
     * The executable graph is the dependency closure reachable from output.
     * ShaderModuleGraphBuilder instantiates, validates, and collects controls/sources
     * only for reachable nodes. The runtime ShaderModuleGraph compiler then compiles
     * that prepared reachable graph. ShaderModuleGraphAnalyzer.analyze(...)
     * reports unreachable nodes as warnings and reports additional editor-facing
     * diagnostics for malformed node params/inputs and unknown input keys.
     *
     * @typedef {object} ShaderModuleGraphConfig
     * @property {Object<string, ShaderModuleGraphNodeConfig>} nodes - Graph nodes keyed by node id.
     * @property {string} output - Final output reference in nodeId.portName format.
     */

    /**
     * Mapping between a flattened ShaderLayer control name and a module-local control name.
     *
     * @typedef {object} ShaderModuleGraphControlRef
     * @property {string} nodeId - Node that owns the local control.
     * @property {string} localName - Module-local control name.
     */

    /**
     * Prepared runtime state used to create a ShaderModuleGraph.
     *
     * This object is produced by ShaderModuleGraphBuilder from a committed graph config.
     * It is not the draft/editor analysis shape and should not be serialized.
     *
     * @typedef {object} ShaderModuleGraphPreparedState
     * @property {boolean} _shaderModuleGraphPreparedState - Internal marker for prepared graph state.
     * @property {ShaderModuleGraphConfig} config - Committed graph configuration.
     * @property {Object<string, ShaderModule>} nodes - Instantiated reachable module nodes.
     * @property {string[]} order - Topologically sorted reachable node ids.
     * @property {Object<string, ShaderModuleGraphControlRef>} controlMap - Flattened control ownership map.
     * @property {Object<string, object|boolean>} controlDefinitions - Flattened control definitions.
     * @property {SourceRequirement[]} sourceDefinitions - Merged source definitions.
     */

    /**
     * Compiled graph output.
     *
     * @typedef {object} ShaderModuleGraphCompileResult
     * @property {string} definitions - GLSL definitions emitted outside the generated graph function.
     * @property {string} functionName - GLSL-safe name of the generated graph function.
     * @property {PortValueType} returnType - Value type returned by the generated graph function.
     * @property {string} execution - Statements and final return statement emitted into the generated graph function.
     */

    // /**
    //  * Return sorted unique numeric channel indexes.
    //  *
    //  * @private
    //  * @param {number[]} channels - Candidate channel indexes.
    //  * @returns {number[]} Sorted unique channel indexes.
    //  */
    // function uniqueSortedSourceChannels(channels) {
    //     return Array.from(new Set((channels || []).filter(Number.isInteger))).sort((a, b) => a - b);
    // }

    // /**
    //  * Merge one module source requirement into a mutable aggregate requirement.
    //  *
    //  * The current ShaderLayer channel setup still calls acceptsChannelCount with legacy
    //  * swizzle width, not actual source metadata channel count. For that reason the merged
    //  * acceptsChannelCount remains permissive while numeric channel requirements are exposed
    //  * separately through sampledChannels and requiredChannelCount.
    //  *
    //  * @private
    //  * @param {SourceRequirement|undefined} current - Existing aggregate requirement.
    //  * @param {SourceRequirement} incoming - Incoming module requirement.
    //  * @param {number} index - Normalized source slot index.
    //  * @returns {SourceRequirement} Merged source requirement.
    //  */
    // function mergeSourceRequirement(current, incoming, index) {
    //     const currentChannels = current && Array.isArray(current.sampledChannels) ?
    //         current.sampledChannels : [];
    //     const incomingChannels = Array.isArray(incoming.sampledChannels) ?
    //         incoming.sampledChannels : [];
    //
    //     const sampledChannels = uniqueSortedSourceChannels(currentChannels.concat(incomingChannels));
    //     const requiredChannelCount = Math.max(
    //         current && Number.isInteger(current.requiredChannelCount) ? current.requiredChannelCount : 0,
    //         Number.isInteger(incoming.requiredChannelCount) ? incoming.requiredChannelCount : 0,
    //         sampledChannels.length ? Math.max(...sampledChannels) + 1 : 0
    //     );
    //
    //     return {
    //         index,
    //         sampledChannels,
    //         requiredChannelCount,
    //         acceptsChannelCount: () => true,
    //         description: buildMergedSourceDescription(index, sampledChannels, requiredChannelCount)
    //     };
    // }

    // /**
    //  * Build a human-readable merged source requirement description.
    //  *
    //  * @private
    //  * @param {number} index - Source slot index.
    //  * @param {number[]} sampledChannels - Sorted sampled channel indexes.
    //  * @param {number} requiredChannelCount - Minimum required source channel count.
    //  * @returns {string} Source requirement description.
    //  */
    // function buildMergedSourceDescription(index, sampledChannels, requiredChannelCount) {
    //     if (!sampledChannels.length) {
    //         return `Modular graph source ${index}.`;
    //     }
    //
    //     const channelWord = sampledChannels.length === 1 ? "channel" : "channels";
    //     const countWord = requiredChannelCount === 1 ? "channel" : "channels";
    //
    //     return `Modular graph source ${index} samples ${channelWord} ${sampledChannels.join(", ")}. ` +
    //         `Requires at least ${requiredChannelCount} ${countWord}.`;
    // }

    /**
     * Prepared runtime ShaderModule graph.
     *
     * This class owns executable graph state produced by ShaderModuleGraphBuilder:
     * instantiated reachable nodes, topological order, flattened controls, source
     * definitions, and cached generated GLSL. It does not analyze draft configs or
     * build itself from raw graph config.
     *
     * Module authors normally work with ShaderModule and
     * ShaderModuleCompileContext, not with ShaderModuleGraph directly.
     */
    class ShaderModuleGraph {
        /**
         * Create a runtime module graph from prepared state.
         *
         * Callers should use ShaderModuleGraphBuilder.build(...) instead of constructing
         * this class directly.
         *
         * @param {ShaderLayer} owner - Owning ShaderLayer.
         * @param {ShaderModuleGraphPreparedState} preparedState - Prepared runtime graph state.
         * @throws {Error} Thrown when preparedState was not produced by ShaderModuleGraphBuilder.
         */
        constructor(owner, preparedState) {
            if (!preparedState) {
                throw new Error("ShaderModuleGraph requires prepared state from ShaderModuleGraphBuilder.");
            }

            /**
             * Owning ShaderLayer.
             *
             * @type {ShaderLayer}
             */
            this.owner = owner;

            /**
             * Committed graph configuration.
             *
             * @type {ShaderModuleGraphConfig}
             */
            this.graphConfig = preparedState.graphConfig;

            /**
             * Instantiated reachable module nodes keyed by graph node id.
             *
             * @type {Object<string, ShaderModule>}
             */
            this.nodes = preparedState.nodes;

            /**
             * Topologically sorted reachable node ids.
             *
             * @type {Array<string>}
             */
            this.order = preparedState.order.slice();

            /**
             * Mapping from flattened ShaderLayer control names to module-local controls.
             *
             * @type {Object<string, ShaderModuleGraphControlRef>}
             */
            this.controlMap = preparedState.controlMap;

            /**
             * Flattened control definitions exposed to the owning ShaderLayer.
             *
             * @type {Object<string, object|boolean>}
             */
            this.controlConfigSchemas = preparedState.controlDefinitions;

            /**
             * Source definitions collected from module source requirements.
             *
             * @type {SourceRequirement[]}
             */
            this.sourceDefinitions = preparedState.sourceDefinitions.slice();

            /**
             * Cached compiled graph output.
             *
             * @private
             * @type {?ShaderModuleGraphCompileResult}
             */
            this._compiled = null;
        }

        /**
         * Return the common prefix used by graph validation and compilation errors.
         *
         * @returns {string} Error message prefix identifying the owning layer.
         */
        errorPrefix() {
            return `ModularShaderLayer '${this.owner.id}'`;
        }

        /**
         * Return flattened UI control definitions exposed by graph nodes.
         *
         * @returns {Object<string, object|boolean>} Flattened control definitions keyed by ShaderLayer control name.
         */
        getControlDefinitions() {
            return $.extend(true, {}, this.controlDefinitions);
        }

        /**
         * Return caller-provided config for one flattened control name.
         *
         * @param {string} flatName - Flat ShaderLayer control name.
         * @returns {*|undefined} Control config value, if the flat name belongs to a graph module.
         */
        getControlConfig(flatName) {
            const ref = this.controlMap[flatName];

            if (!ref) {
                return undefined;
            }

            const module = this.nodes[ref.nodeId];

            return module ? typeof module.controlConfigs[ref.localName] : undefined;
        }

        /**
         * Return built-in use_* params contributed by graph nodes.
         *
         * These values are passed into ShaderLayer.resetChannel(...) so source/channel
         * setup can see graph-derived built-in declarations.
         *
         * @returns {object} Built-in params keyed by use_* control name.
         */
        getBuiltInParams() {
            const out = {};

            for (const flatName in this.controlMap) {
                if (!flatName.startsWith("use_")) {
                    continue;
                }

                const value = this.getControlConfig(flatName);
                if (value !== undefined) {
                    out[flatName] = value;
                }
            }

            return out;
        }

        /**
         * Return graph-derived source definitions.
         *
         * The returned array is a shallow copy so callers cannot replace the graph's
         * internal source definition list.
         *
         * @returns {SourceRequirement[]} Source definitions collected from graph nodes.
         */
        getSourceDefinitions() {
            return this.sourceDefinitions.slice();
        }

        /**
         * Return GLSL definitions emitted by graph nodes and the generated graph function.
         *
         * This compiles the graph on first use. The returned code belongs in shader
         * definition scope, not inside a ShaderLayer execution body.
         *
         * @returns {string} GLSL definitions and generated graph function.
         * @throws {Error} Thrown when graph compilation fails.
         */
        getFragmentShaderDefinition() {
            const compiled = this._getCompiled();

            return [
                compiled.definitions,
                `${compiled.returnType} ${compiled.functionName}() {
${compiled.execution}
}`
            ].filter(Boolean).join("\n\n");
        }

        /**
         * Return the GLSL-safe generated graph function name.
         *
         * @returns {string} Generated graph function name.
         * @throws {Error} Thrown when graph compilation fails.
         */
        getFunctionName() {
            return this._getCompiled().functionName;
        }

        /**
         * Return a GLSL call expression for the generated graph function.
         *
         * @returns {string} Generated graph function call expression.
         * @throws {Error} Thrown when graph compilation fails.
         */
        getFunctionCall() {
            return `${this.getFunctionName()}()`;
        }

        /**
         * Return a ShaderLayer execution body that directly returns the graph function call.
         *
         * This is valid only when the surrounding ShaderLayer function return type matches
         * the graph return type.
         *
         * @returns {string} GLSL execution body.
         * @throws {Error} Thrown when graph compilation fails.
         */
        getFragmentShaderExecution() {
            return `return ${this.getFunctionCall()};`;
        }


        /**
         * Get the result of compiling the graph.
         *
         * Caches the compiled result for faster repeated retrieval.
         *
         * @private
         * @returns {ShaderModuleGraphCompileResult}
         */
        _getCompiled() {
            if (!this._compiled) {
                this._compiled = this._compile();
            }

            return this._compiled;
        }

        /**
         * Compile the graph into GLSL definitions and execution code.
         *
         * The compiler walks nodes in topological order, resolves
         * input expressions, asks each ShaderModule to compile itself, validates compiled
         * outputs against declared output ports, and emits the final graph return.
         *
         * @private
         * @returns {ShaderModuleGraphCompileResult} Compiled graph definitions and execution body.
         * @throws {Error} Thrown when a module fails to compile one of its declared outputs.
         */
        _compile() {
            const globalScopeDefinitions = [];
            const statements = [];
            const compiledOutputs = {};

            console.log("compile order", this.order);

            for (const nodeId of this.order) {
                console.log("compiling", nodeId);

                const node = this.nodes[nodeId];
                const globalScopeDefinition = node.getFragmentShaderDefinition();

                if (globalScopeDefinition) {
                    globalScopeDefinitions.push(globalScopeDefinition.trim());
                }

                const resolvedInputs = this._resolveNodeInputs(node, compiledOutputs);

                const context = new ShaderModuleCompileContext(this, node, resolvedInputs);
                const compiled = node.compile(context) || {};
                const outputDefs = node.getOutputPorts();
                const nodeOutputs = {};

                for (const portName of Object.keys(outputDefs)) {
                    const declared = outputDefs[portName];
                    const actual = compiled.outputs && compiled.outputs[portName];

                    if (!actual || !actual.expr) {
                        throw new Error(`${this.errorPrefix()}: node '${nodeId}' did not compile output '${portName}'.`);
                    }

                    if (actual.type !== declared.type) {
                        throw new Error(
                            `${this.errorPrefix()}: node '${nodeId}' output '${portName}' declared ${declared.type} ` +
                            `but compiled ${actual.type}.`
                        );
                    }

                    nodeOutputs[portName] = {
                        type: actual.type,
                        expr: actual.expr
                    };
                }

                if (compiled.statements) {
                    statements.push(compiled.statements.trim());
                }

                compiledOutputs[nodeId] = nodeOutputs;
            }

            const { result: graphOutputRef } = parsePortRef(this.graphConfig.output, "graph.output");

            console.log(compiledOutputs);
            console.log(graphOutputRef);

            const output = compiledOutputs[graphOutputRef.nodeId] && compiledOutputs[graphOutputRef.nodeId][graphOutputRef.portName];

            if (!output) {
                throw new Error(`${this.errorPrefix()}: graph.output did not compile.`);
            }

            validateType(output.type, "graph.output");

            if (output.type === "void") {
                throw new Error(`${this.errorPrefix()}: graph.output compiled to void.`);
            }

            this._compiled = {
                definitions: globalScopeDefinitions.join("\n"),
                functionName: $.FlexRenderer.sanitizeKey(`${this.owner.uid}_module_graph`),
                returnType: output.type,
                execution: `${statements.join("\n\n")}\n\nreturn ${output.expr};`
            };

            return this._compiled;
        }

        /**
         * Resolve already compiled input expressions for one node.
         *
         * @private
         * @param {ShaderModule} node - Node whose inputs should be resolved.
         * @param {Object<string, Object<string, ShaderModuleOutput>>} compiledOutputs - Compiled outputs keyed by node id and port name.
         * @returns {Object<string, ShaderModuleOutput>} Resolved inputs keyed by input port name.
         * @throws {Error} Thrown when an input references an output that has not been compiled yet.
         */
        _resolveNodeInputs(node, compiledOutputs) {
            const resolved = new Map();

            const inputPorts = node.getInputPorts();
            const inputRefs = node.inputRefs;

            for (const inputName of Object.keys(inputPorts)) {
                const inputRef = inputRefs[inputName];

                const output = compiledOutputs[inputRef.nodeId][inputRef.portName];

                if (!output) {
                    throw new Error(`${this.errorPrefix()}: node '${node.id}' input '${inputName}' references output '${inputRef}' before it is compiled.`);
                }

                resolved[inputName] = output;
            }

            return resolved;
        }
    }

    $.FlexRenderer.ShaderModuleGraph = ShaderModuleGraph;

    /**
     * @typedef {object} ShaderModuleGraphConfigTemplate
     */

    $.FlexRenderer.ShaderModuleGraphConfigTemplateRegistry = class {
        /**
         * Registers a shader module graph config template.
         *
         * @param {string} key - String key to register the template under.
         * @param {ShaderModuleGraphConfigTemplate} template - Template to be registered.
         * @returns {void}
         */
        static register(key, template) {
            const type = this._validateShaderModuleClass(template);

            if (type === null) {
                return;
            }

            if (this._templates.has(type)) {
                $.console.warn(`ShaderModule '${type}' already registered, overwriting!`);
            }

            this._templates[type] = template;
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

    $.FlexRenderer.ShaderModuleGraphConfigTemplateRegistry._templates = new Map([
        ["identity", {
            nodes: {
                src: {
                    type: "sample-source-channels",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [0, 1, 2, 3],
                    },
                },
            },
            output: "src.value",
        }],
        ["negative", {
            nodes: {
                src: {
                    type: "sample-source-channels",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [0, 1, 2, 3],
                    },
                },
                invert: {
                    type: "invert",
                    params: {
                        // TODO
                    },
                    inputs: {
                        color: "src.value",
                    },
                },
            },
            output: "invert.inverted",
        }],
        ["heatmap", {
            nodes: {
                src: {
                    type: "sample-source-channels",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [0, 1, 2, 3],
                    },
                },
                heatmap: {
                    type: "heatmap",
                    inputs: {
                        value: "src.value",
                    },
                    controls: {
                        color: "#00ffff",
                    },
                }
            },
            output: "heatmap.color",
        }],
        ["sobel", {
            nodes: {
                neighborhood: {
                    type: "sample-neighborhood-3x3",
                    params: {
                        sourceIndex: 0,
                        channelIndexes: [0, 1, 2]
                    }
                },
                sobel: {
                    type: "sobel-gradient",
                    inputs: {
                        upperLeft: "neighborhood.upperLeft",
                        up: "neighborhood.up",
                        upperRight: "neighborhood.upperRight",
                        left: "neighborhood.left",
                        center: "neighborhood.center",
                        right: "neighborhood.right",
                        lowerLeft: "neighborhood.lowerLeft",
                        down: "neighborhood.down",
                        lowerRight: "neighborhood.lowerRight"
                    }
                },
                magnitude: {
                    type: "gradient-magnitude",
                    inputs: {
                        gx: "sobel.gx",
                        gy: "sobel.gy"
                    }
                },
                grayscale: {
                    type: "grayscale-colorize",
                    inputs: {
                        value: "magnitude.magnitude"
                    }
                }
            },
            output: "grayscale.color"
        }],
    ]);



    // {
    //     severity: "error",
    //         code: "unsupported-value-type",
    //     message: `${label} has unsupported value type '${type}'.`,
    //     path,
    //     details: {
    //         type: type,
    //     },
    // }

    /**
     * @typedef {object} ControlConfigSchema  // TODO?
     */

    /**
     * @typedef {object} SourceRequirement  // TODO?
     */

    /**
     * @typedef {object} NodeAnalysisResult
     * @property {typeof ShaderModule} ModuleClass
     * @property {Map<string, Port>} inputPorts
     * @property {Map<string, Port>} outputPorts
     * @property {Map<string, ControlConfigSchema>} controlConfigSchemas
     * @property {Array<SourceRequirement>} sourceRequirements
     */

    /**
     * Shader module graph analysis result.
     *
     * @typedef {object} ShaderModuleGraphAnalysisResult
     * @property {Map<string, NodeAnalysisResult | null>} [nodes] - Node analysis results keyed by node ID.
     * @property {Array<string>} [order] - Best-effort topological order for reachable nodes.
     * @property {PortRef | null} graphOutputRef - Parsed graph output reference, when valid.
     * @property {Set<string>} [reachableNodeIds] - Node IDs that are reachable from the graph output node.
     * @property {Set<string>} [unreachableNodeIds] - Node IDs that are not reachable from the graph output node.
     * @property {Map<string, object | boolean>} [controlConfigSchemas] - Flattened control config schemas collected from reachable nodes.
     * @property {Map<string, ShaderModuleGraphControlRef>} [controlMap] - Flattened control ownership map for reachable nodes.
     * @property {Map<string, SourceRequirement>} [sourceDefinitions] - Merged source requirements collected from reachable nodes.
     */

    /**
     * Analyzer for ShaderModuleGraph configs.
     *
     * Use this class from editors, demos, and visual graph tooling that need structured
     * diagnostics for invalid intermediate graph states. Analysis does not compile GLSL
     * or build a committed runtime graph.
     */
    class ShaderModuleGraphAnalyzer {
        /**
         * Analyze a module graph config.
         *
         * @param {*} rawGraphConfig - Raw graph configuration.
         * @returns {{result: ShaderModuleGraphAnalysisResult | null, diagnostics: Array<Diagnostic>}} Structured analysis result.
         */
        static analyze(rawGraphConfig) {
            const output = {
                result: null,
                diagnostics: [],
            };

            if (!isPlainObject(rawGraphConfig)) {
                output.diagnostics.push({
                    severity: "error",
                    code: "invalid-graph-configuration-type",
                    message: `{graph} must be a plain object.`,
                });

                return output;
            }

            let rawNodeConfigs = rawGraphConfig.nodes;

            if (rawNodeConfigs === undefined) {
                output.diagnostics.push({
                    severity: "error",
                    code: "missing-nodes-configuration",
                    message: `{graph.nodes} is required.`,
                });
            } else if (!isPlainObject(rawNodeConfigs)) {
                output.diagnostics.push({
                    severity: "error",
                    code: "nodes-configuration-invalid-type",
                    message: `{graph.nodes} must be a plain object.`,
                });

                rawNodeConfigs = undefined;
            }

            let rawGraphOutputRef = rawGraphConfig.output;

            if (rawGraphOutputRef === undefined) {
                output.diagnostics.push({
                    severity: "error",
                    code: "missing-graph-output",
                    message: `{graph.output} is required.`,
                });
            } else if (typeof rawGraphOutputRef !== "string") {
                output.diagnostics.push({
                    severity: "error",
                    code: "graph-output-invalid-type",
                    message: `{graph.output} must be a string.`,
                });

                rawGraphOutputRef = undefined;
            }

            if (rawNodeConfigs === undefined) {
                return output;
            }

            output.result = {};

            const { result: nodes, diagnostics: nodeConfigsDiagnostics} = ShaderModuleGraphAnalyzer._analyzeNodes(rawNodeConfigs);

            output.result.nodes = nodes;
            output.diagnostics.push(...nodeConfigsDiagnostics);

            if (rawGraphOutputRef === undefined) {
                return output;
            }

            const { result: graphOutputRef, diagnostics: graphOutputRefDiagnostics } = ShaderModuleGraphAnalyzer._parseGraphOutputRef(rawGraphOutputRef, nodes);

            output.result.graphOutputRef = graphOutputRef;
            output.diagnostics.push(...graphOutputRefDiagnostics);

            if (graphOutputRef === null) {
                return output;
            }

            const { result: topology, diagnostics: topologyDiagnostics } = ShaderModuleGraphAnalyzer._analyzeTopology(nodes, graphOutputRef);

            output.result.reachableNodeIds = topology.reachableNodeIds;
            output.result.order = topology.order;
            output.diagnostics.push(...topologyDiagnostics);

            // ShaderModuleGraphAnalyzer._collectControls(state);
            //     controlConfigSchemas: state.controlConfigSchemas || {},
            //     controlMap: state.controlMap || {},

            // ShaderModuleGraphAnalyzer._collectSources(state);
            //     sourceDefinitions: createSourceDefinitionDescriptorsForAnalysis(state.sourceDefinitions),

            return output;
        }

        /**
         * Analyze the node configuration object.
         *
         * @private
         * @param {Object<*, *>} rawNodeConfigs - Raw node configuration object keyed by node ID.
         * @returns {{result: Map<string, NodeAnalysisResult | null>, diagnostics: Array<Diagnostic>}}
         */
        static _analyzeNodes(rawNodeConfigs) {
            const output = {
                result: new Map(),
                diagnostics: [],
            };

            for (const nodeId of Object.keys(rawNodeConfigs)) {
                const { result, diagnostics } = ShaderModuleGraphAnalyzer._analyzeNode(nodeId, rawNodeConfigs);

                output.result.set(nodeId, result);
                output.diagnostics.push(...diagnostics);
            }

            return output;
        }

        /**
         * Analyze one node's configuration.
         *
         * @private
         * @param {string} rawTargetNodeId - ID of node to analyze.
         * @param {Object<*, *>} rawNodeConfigs - Raw node configuration object keyed by node ID.
         * @returns {{result: NodeAnalysisResult | null, diagnostics: Array<Diagnostic>}}
         */
        static _analyzeNode(rawTargetNodeId, rawNodeConfigs) {
            const output = {
                result: null,
                diagnostics: [],
            };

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
                output.diagnostics.push({
                    severity: "error",
                    code: "node-id-invalid-value",
                    message: `Node ID '${rawTargetNodeId}' is not GLSL-safe.`,
                    details: {
                        nodeId: rawTargetNodeId,
                    }
                });

                return output;
            }

            const targetNodeConfig = rawNodeConfigs[rawTargetNodeId];

            if (!isPlainObject(targetNodeConfig)) {
                output.diagnostics.push({
                    severity: "error",
                    code: "invalid-node-config-type",
                    message: `Configuration for node '${rawTargetNodeId}' must be a plain object.`,
                    details: {
                        nodeId: rawTargetNodeId,
                    }
                });

                return output;
            }

            let params = targetNodeConfig.params;

            if (params === undefined) {
                params = {};
            }

            if (!isPlainObject(params)) {
                output.diagnostics.push({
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
                output.diagnostics.push({
                    severity: "error",
                    code: "invalid-node-inputs-type",
                    message: `{inputs} in configuration of node '${rawTargetNodeId}' must be a plain object.`,
                    details: {
                        nodeId: rawTargetNodeId,
                    }
                });

                inputRefs = undefined;
            }

            let moduleType = targetNodeConfig.type;

            if (typeof moduleType !== "string" || moduleType.length === 0) {
                output.diagnostics.push({
                    severity: "error",
                    code: "invalid-module-type",
                    message: `{type} in configuration of node '${rawTargetNodeId}' must be a non-empty string.`,
                    details: {
                        nodeId: rawTargetNodeId,
                    }
                });

                moduleType = undefined;
            }

            if (params === undefined || inputRefs === undefined || moduleType === undefined) {
                return output;
            }

            const ModuleClass = ShaderModuleRegistry.get(moduleType);

            if (ModuleClass === undefined) {
                output.diagnostics.push({
                    severity: "error",
                    code: "unknown-module-type",
                    message: `Unknown module type '${moduleType}' for node '${rawTargetNodeId}'.`,
                    details: {
                        nodeId: rawTargetNodeId,
                    }
                });

                return output;
            }

            const paramSchemas = ModuleClass.paramSchemas();

            const paramDiagnostics = ShaderModule.validateParams(params, paramSchemas);

            if (hasErrorDiagnostics(paramDiagnostics)) {
                output.diagnostics.push({
                    severity: "error",
                    code: "node-param-validation-failed",
                    message: `{params} in configuration of node '${rawTargetNodeId}' are invalid.`,
                    details: {
                        nodeId: rawTargetNodeId,
                        moduleType: moduleType,
                        paramDiagnostics: paramDiagnostics,
                    }
                });

                return output;
            }

            if (paramDiagnostics.length > 0) {
                output.diagnostics.push({
                    severity: "info",
                    code: "node-param-validation",
                    message: `Validation of {params} in configuration of node '${rawTargetNodeId}' emitted diagnostics.`,
                    details: {
                        nodeId: rawTargetNodeId,
                        moduleType: moduleType,
                        paramDiagnostics: paramDiagnostics,
                    }
                });
            }

            const node = {};

            node.ModuleClass = ModuleClass;

            // Should be validated at registration.
            node.controlConfigSchemas = ModuleClass.controlConfigSchemas();

            try {
                node.inputPorts = ModuleClass.resolveInputPorts(params);
            } catch (e) {
                output.diagnostics.push({
                    severity: "error",
                    code: "node-inputs-resolution-failed",
                    message: `The implementation of {resolveInputPorts} of module type '${moduleType}' threw an error and the module type will not function properly. Do not use this module type.`,
                    details: {
                        nodeId: rawTargetNodeId,
                        moduleType: moduleType,
                        error: { message: e.message, stack: e.stack },
                    }
                });

                node.inputPorts = null;
            }

            node.outputPorts = ModuleClass.resolveOutputPorts(params); // TODO

            try {
                node.outputPorts = ModuleClass.resolveOutputPorts(params);
            } catch (e) {
                output.diagnostics.push({
                    severity: "error",
                    code: "node-output-resolution-failed",
                    message: `The implementation of {resolveOutputPorts} of module type '${moduleType}' threw an error and the module type will not function properly. Do not use this module type.`,
                    details: {
                        nodeId: rawTargetNodeId,
                        moduleType: moduleType,
                        error: { message: e.message, stack: e.stack },
                    }
                });

                node.outputPorts = null;
            }

            try {
                node.sourceRequirements = ModuleClass.resolveSourceRequirements(params);
            } catch (e) {
                output.diagnostics.push({
                    severity: "warning",  // only a warning because it is currently not necessary for compilation or operation
                    code: "node-source-requirement-resolution-failed",
                    message: `The implementation of {resolveSourceRequirements} of module type '${moduleType}' threw an error and the module type might not function properly.`,
                    details: {
                        nodeId: rawTargetNodeId,
                        moduleType: moduleType,
                        error: { message: e.message, stack: e.stack },
                    }
                });

                node.sourceRequirements = null;
            }

            node.inputEdges = new Map();

            for (const inputName of Object.keys(inputRefs)) {
                if (node.inputPorts !== null && !Object.hasOwn(node.inputPorts, inputName)) {
                    output.diagnostics.push({
                        severity: "warning",
                        code: "unknown-input-port",
                        message: `{inputs} in configuration of node '${rawTargetNodeId}' reference an unknown input port '${inputName}' for module type '${moduleType}'.`,
                        details: {
                            nodeId: rawTargetNodeId,
                            moduleType: moduleType,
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
                    output.diagnostics.push({
                        severity: "warning",
                        code: "node-input-reference-parsing-failed",
                        message: `Parsing of reference for input '${inputName}' in {inputs} in configuration of node '${rawTargetNodeId}' failed.`,
                        details: {
                            nodeId: rawTargetNodeId,
                            inputPortName: inputName,
                            inputRef: inputRef,
                            reason: error,
                        }
                    });
                }

                node.inputEdges.set(inputName, result);
            }

            if (node.inputPorts !== null) {
                for (const inputName of Object.keys(node.inputPorts)) {
                    if (node.inputEdges.has(inputName)) {
                        continue;
                    }

                    output.diagnostics.push({
                        severity: "error",
                        code: "missing-input",
                        message: `{inputs} in configuration of node '${rawTargetNodeId}' is missing an input for input port '${inputName}' for module type '${moduleType}'.`,
                        details: {
                            nodeId: rawTargetNodeId,
                            inputPortName: inputName,
                        }
                    });
                }
            }

            output.result = node;

            return output;
        }

        /**
         * Validate the final graph output reference.
         *
         * @private
         * @param {string} rawGraphOutputRef
         * @param {Map<string, NodeAnalysisResult | null>} nodes
         * @returns {{result: PortRef | null, diagnostics: Array<Diagnostic>}}
         */
        static _parseGraphOutputRef(rawGraphOutputRef, nodes) {
            const output = {
                result: null,
                diagnostics: [],
            };

            const { result: graphOutputRef, error } = parsePortRef(rawGraphOutputRef, "graph.output");

            if (graphOutputRef === null) {
                output.diagnostics.push({
                    severity: "error",
                    code: `graph-output-${error.code}`,
                    message: `${error.message}`,
                });

                return output;
            }

            const graphOutputNode = nodes.get(graphOutputRef.nodeId);

            if (graphOutputNode === undefined) {
                output.diagnostics.push({
                    severity: "error",
                    code: "unknown-graph-output-node",
                    message: `graph.output references unknown node '${graphOutputRef.nodeId}'.`,
                });

                return output;
            }

            if (graphOutputNode === null || graphOutputNode.outputPorts === null) {
                return output;  // node failed analysis
            }

            const graphOutputPort = graphOutputNode.outputPorts[graphOutputRef.portName];

            if (graphOutputPort === undefined) {
                output.diagnostics.push({
                    severity: "error",
                    code: "unknown-graph-output-port",
                    message: `graph.output references unknown output port '${graphOutputRef.portName}' of node '${graphOutputRef.nodeId}'.`,
                });

                return output;
            }

            output.result = graphOutputRef;

            return output;
        }

        /**
         * Uses DFS to find nodes reachable from the graph output and their compile order.
         *
         * @private
         * @param nodes
         * @param graphOutputRef
         * @returns {{result: {reachableNodeIds: Set<string>, order: Array<string>}, diagnostics: Array<Diagnostic>}}
         */
        static _analyzeTopology(nodes, graphOutputRef) {
            const order = [];
            const diagnostics = [];

            const state = new Map();  // node ID -> "visiting", "visited"
            const path = [];

            const visit = (nodeId) => {
                const s = state.get(nodeId);

                if (s === "visited") {
                    return;
                }

                if (s === "visiting") {
                    const cycle = [...path.slice(path.indexOf(nodeId)), nodeId];

                    diagnostics.push({
                        severity: "error",
                        code: "graph-cycle",
                        message: `Graph cycle detected: ${cycle.join(" -> ")}.`,
                        details: {
                            cycle: cycle,
                        }
                    });

                    return;
                }

                state.set(nodeId, "visiting");
                path.push(nodeId);

                const node = nodes.get(nodeId);

                if (node !== null) {   // null = node failed analysis
                    for (const [inputName, ref] of node.inputEdges.entries()) {
                        if (ref === null) {
                            continue;   // failed parse, already reported
                        }

                        const otherNode = nodes.get(ref.nodeId);

                        if (otherNode === undefined) {
                            diagnostics.push({
                                severity: "error",
                                code: "unknown-node",
                                message: `Input '${inputName}' of node '${nodeId}' references unknown node '${ref.nodeId}'.`,
                                details: {
                                    nodeId,
                                    inputPortName: inputName,
                                    referencedNodeId: ref.nodeId,
                                },
                            });

                            continue;
                        }

                        if (otherNode === null || otherNode.outputPorts === null) {
                            continue;  // node failed analysis
                        }

                        if (!otherNode.outputPorts.has(ref.portName)) {
                            diagnostics.push({
                                severity: "error",
                                code: "unknown-port",
                                message: `Input '${inputName}' of node '${nodeId}' references unknown port '${ref.portName}' of node '${ref.nodeId}'.`,
                                details: {
                                    nodeId,
                                    inputPortName: inputName,
                                    referencedNodeId: ref.nodeId,
                                    referencedPortName: ref.portName,
                                },
                            });

                            continue;
                        }

                        visit(ref.nodeId);
                    }
                }

                path.pop();
                state.set(nodeId, "visited");
                order.push(nodeId);
            };

            visit(graphOutputRef.nodeId);

            const reachableNodeIds = new Set(state.keys());
            const unreachableNodeIds = nodes.keys().filter(id => !reachableNodeIds.has(id));

            for (const nodeId of unreachableNodeIds) {
                diagnostics.push({
                    severity: "warning",
                    code: "unreachable-node",
                    message: `Node '${nodeId}' is not reachable from graph.output and will not affect the compiled shader.`,
                });
            }

            return {
                result: {
                    reachableNodeIds: reachableNodeIds,
                    order: order,
                },
                diagnostics: diagnostics,
            };
        }

        // /**
        //  * Collect control metadata from reachable nodes.
        //  *
        //  * @private
        //  * @param {Map<string, NodeAnalysisResult | null>} nodes
        //  * @param {Set<string>} reachableNodeIds
        //  * @returns {void}
        //  */
        // static _collectControls(nodes, reachableNodeIds) {
        //     for (const nodeId of reachableNodeIds) {
        //         const node = nodes.get(nodeId);
        //
        //         if (node === null) {
        //             continue;
        //         }
        //
        //         const defs = node.controlConfigSchemas;
        //
        //         for (const localName of Object.keys(defs)) {
        //             const node = state.nodes[nodeId];
        //             const flatName = localName.startsWith("use_") ?
        //                 localName : node.getControlName(localName);
        //
        //             if (state.controlConfigSchemas[flatName]) {
        //                 diagnostics.push({
        //                     severity: "error",
        //                     code: "duplicate-module-control",
        //                     message: `Duplicate module control '${flatName}'.`,
        //                     path: ["nodes", nodeId],
        //                     nodeId,
        //                     details: {
        //                         flatName,
        //                         localName
        //                     }
        //                 });
        //                 continue;
        //             }
        //
        //             state.controlConfigSchemas[flatName] = $.extend(true, {}, defs[localName]);
        //             state.controlMap[flatName] = {
        //                 nodeId,
        //                 localName
        //             };
        //         }
        //     }
        // }

        // /**
        //  * Collect source requirements from reachable nodes.
        //  *
        //  * @private
        //  * @param {Map<string, NodeAnalysisResult | null>} nodes
        //  * @param {Set<string>} reachableNodeIds
        //  * @returns {void}
        //  */
        // static _collectSources(nodes, reachableNodeIds) {
        //     const sources = [];
        //
        //     for (const nodeId of reachableNodeIds) {
        //         const node = nodes.get(nodeId);
        //
        //         if (node === null) {
        //             continue;
        //         }
        //
        //         const sourceRequirements = node.sourceRequirements;
        //
        //         for (const sourceRequirement of sourceRequirements) {
        //             if (!Number.isInteger(rawIndex) || rawIndex < 0) {
        //                 continue;
        //             }
        //
        //             sources[rawIndex] = mergeSourceRequirement(sources[sourceRequirement.index], sourceRequirement, rawIndex);
        //         }
        //     }
        //
        //     sourceDefinitions = [];
        //     for (let index = 0; index < sources.length; index++) {
        //         state.sourceDefinitions[index] = sources[index] || {
        //             index,
        //             sampledChannels: [],
        //             requiredChannelCount: 0,
        //             acceptsChannelCount: () => true,
        //             description: `Unused modular graph source slot ${index}.`
        //         };
        //     }
        // }
    }

    $.FlexRenderer.ShaderModuleGraphAnalyzer = ShaderModuleGraphAnalyzer;

    /**
     * Builder for committed ShaderModuleGraph configs.
     *
     * Use this class when a graph config is ready to become executable runtime state.
     * Invalid committed configs are reported by thrown errors. Draft/editor validation
     * should use ShaderModuleGraphAnalyzer before calling this builder.
     */
    class ShaderModuleGraphBuilder {
        /**
         * Build a prepared runtime ShaderModuleGraph from a committed graph config.
         *
         * @param {ShaderLayer} owner - Owning ShaderLayer.
         * @param {ShaderModuleGraphConfig} graphConfig - Committed graph configuration.
         * @returns {ShaderModuleGraph} Prepared runtime graph.
         * @throws {Error} Thrown when the committed graph config is invalid.
         */
        static build(owner, graphConfig) {
            const state = {
                owner,
                graphConfig: graphConfig || {},
                nodes: {},
                order: [],
                controlMap: {},
                controlDefinitions: {},
                sourceDefinitions: []
            };

            const { result: analysisResult, diagnostics } = ShaderModuleGraphAnalyzer.analyze(graphConfig);

            logDiagnostics(diagnostics, "build");

            console.log("analysis result", analysisResult);

            const graphOutputRef = analysisResult.graphOutputRef;

            if (graphOutputRef === undefined || graphOutputRef === null) {
                throw new Error("Analysis is missing graphOutputRef.");
            }

            const order = analysisResult.order;

            if (order === undefined || order === null) {
                throw new Error("Analysis is missing order.");
            }

            state.order = order;

            for (const nodeId of order) {
                const node = analysisResult.nodes.get(nodeId);

                if (node === null) {
                    throw new Error("Analysis is missing node");
                }

                const ModuleClass = node.ModuleClass;

                state.nodes[nodeId] = new ModuleClass(
                    nodeId,
                    $.FlexRenderer.sanitizeKey(`${state.owner.uid}_${nodeId}`),
                    owner,
                    node.controlConfigSchemas,
                    node.inputRefs,
                );
            }

            return new ShaderModuleGraph(
                owner,
                state,
            );
        }

        // /**
        //  * Validate graph edges, check port types, detect cycles, and compute node order.
        //  *
        //  * The final graph output must resolve to one supported non-void output port.
        //  *
        //  * @private
        //  * @param {object} state - Runtime build state.
        //  * @returns {void}
        //  * @throws {Error} Thrown when an edge, port type, cycle, or final output is invalid.
        //  */
        // static _validateAndSort(state) {
        //     const visited = {};
        //     const visiting = {};
        //     const order = [];
        //
        //     const visit = (nodeId) => {
        //         if (visited[nodeId]) {
        //             return;
        //         }
        //
        //         if (visiting[nodeId]) {
        //             throw new Error(`${this._errorPrefix(state)}: graph cycle detected at node '${nodeId}'.`);
        //         }
        //
        //         const node = state.nodes[nodeId];
        //         if (!node) {
        //             throw new Error(`${this._errorPrefix(state)}: unknown node '${nodeId}'.`);
        //         }
        //
        //         visiting[nodeId] = true;
        //
        //         const inputDefs = node.getInputPorts;
        //         const inputRefs = node.rawInputRefs || {};
        //
        //         for (const inputName of Object.keys(inputDefs)) {
        //             const inputDef = inputDefs[inputName] || {};
        //             validateType(state, inputDef.type, `node '${nodeId}' input '${inputName}'`);
        //
        //             const ref = inputRefs[inputName];
        //             if (!ref) {
        //                 if (inputDef.required) {
        //                     throw new Error(`${this._errorPrefix(state)}: node '${nodeId}' missing required input '${inputName}'.`);
        //                 }
        //                 continue;
        //             }
        //
        //             const parsed = this._parseRef(state, ref, `node '${nodeId}' input '${inputName}'`);
        //             const sourceNode = state.nodes[parsed.nodeId];
        //
        //             if (!sourceNode) {
        //                 throw new Error(`${this._errorPrefix(state)}: node '${nodeId}' input '${inputName}' references unknown node '${parsed.nodeId}'.`);
        //             }
        //
        //             const outputDefs = sourceNode.getOutputPorts();
        //             const outputDef = outputDefs[parsed.portName];
        //
        //             if (!outputDef) {
        //                 throw new Error(`${this._errorPrefix(state)}: node '${nodeId}' input '${inputName}' references unknown output '${ref}'.`);
        //             }
        //
        //             validateType(state, outputDef.type, `node '${parsed.nodeId}' output '${parsed.portName}'`);
        //
        //             if (inputDef.type !== outputDef.type) {
        //                 throw new Error(
        //                     `${this._errorPrefix(state)}: node '${nodeId}' input '${inputName}' expects ${inputDef.type} ` +
        //                     `but '${ref}' outputs ${outputDef.type}.`
        //                 );
        //             }
        //
        //             visit(parsed.nodeId);
        //         }
        //
        //         visiting[nodeId] = false;
        //         visited[nodeId] = true;
        //         order.push(nodeId);
        //     };
        //
        //     const graphOutputRef = parsePortRef(state.graphConfig.output, "graph.output");
        //     visit(graphOutputRef.nodeId);
        //
        //     const graphOutputNode = state.nodes[graphOutputRef.nodeId];
        //     if (!graphOutputNode) {
        //         throw new Error(`${this._errorPrefix(state)}: graph.output references unknown node '${graphOutputRef.nodeId}'.`);
        //     }
        //
        //     const graphOutputPort = graphOutputNode.getOutputPorts()[graphOutputRef.portName];
        //     if (!graphOutputPort) {
        //         throw new Error(`${this._errorPrefix(state)}: graph.output references unknown port '${state.graphConfig.output}'.`);
        //     }
        //
        //     validateType(graphOutputPort.type, "graph.output");
        //
        //     if (graphOutputPort.type === "void") {
        //         throw new Error(`${this._errorPrefix(state)}: graph.output must not resolve to void.`);
        //     }
        //
        //     state.order = order;
        // }

        // static _instantiateNodes(state) {
        //     state.nodes = {};
        //
        //     const outputRef = this._parseRef(state, state.config.output, "graph.output");
        //     const visited = {};
        //     const visiting = {};
        //
        //     const instantiateReachable = (nodeId) => {
        //         if (visited[nodeId]) {
        //             return;
        //         }
        //
        //         if (visiting[nodeId]) {
        //             return;
        //         }
        //
        //         visiting[nodeId] = true;
        //
        //         const sanitized = $.FlexRenderer.sanitizeKey(nodeId);
        //         if (sanitized !== nodeId) {
        //             throw new Error(`${this._errorPrefix(state)}: node id '${nodeId}' is not GLSL-safe. Use '${sanitized}' or another stable id.`);
        //         }
        //
        //         if (!Object.prototype.hasOwnProperty.call(state.config.nodes, nodeId)) {
        //             throw new Error(`${this._errorPrefix(state)}: unknown node '${nodeId}'.`);
        //         }
        //
        //         const nodeConfig = state.config.nodes[nodeId];
        //
        //         if (!nodeConfig || typeof nodeConfig !== "object" || Array.isArray(nodeConfig)) {
        //             throw new Error(`${this._errorPrefix(state)}: node '${nodeId}' must be an object.`);
        //         }
        //
        //         const moduleType = nodeConfig.type;
        //         const ModuleClass = $.FlexRenderer.ShaderModuleRegistry.get(moduleType);
        //
        //         if (!ModuleClass) {
        //             throw new Error(`${this._errorPrefix(state)}: unknown module type '${moduleType}' for node '${nodeId}'.`);
        //         }
        //
        //         const node = new ModuleClass(nodeId, {
        //             uid: $.FlexRenderer.sanitizeKey(`${state.owner.uid}_${nodeId}`),
        //             owner: state.owner,
        //             config: nodeConfig
        //         });
        //
        //         state.nodes[nodeId] = node;
        //
        //         const inputPorts = node.getInputPorts();
        //         const inputRefs = node.inputRefs || {};
        //
        //         for (const inputPortName of Object.keys(inputPorts)) {
        //             const ref = inputRefs[inputPortName];
        //
        //             if (!ref) {
        //                 continue;
        //             }
        //
        //             const parsed = this._parseRef(state, ref, `node '${nodeId}' input '${inputPortName}'`);
        //             instantiateReachable(parsed.nodeId);
        //         }
        //
        //         visiting[nodeId] = false;
        //         visited[nodeId] = true;
        //     };
        //
        //     instantiateReachable(outputRef.nodeId);
        // }
    }

    $.FlexRenderer.ShaderModuleGraphBuilder = ShaderModuleGraphBuilder;

})(OpenSeadragon);
