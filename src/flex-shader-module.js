(function($) {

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
     * @typedef {Map<string, Param>} Params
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
     * @typedef {Map<string, Port>} Ports
     */

    /**
     * Source slot declared by a ShaderModule.
     *
     * @typedef {object} SourceSlot
     * @property {Set<number>} [sampledChannels] - Zero-based channel indexes sampled from the source.
     * @property {string} [description] - Optional human-readable source slot description.
     */

    /**
     * @typedef {Map<number, SourceSlot>} SourceSlots
     */

    /**
     * A single typed compiled value.
     *
     * @typedef {object} CompiledValue
     * @property {PortValueType} type - Compiled value type.
     * @property {string} expr - Expression (GLSL) which resolves to the value.
     */

    /**
     * Result returned by ShaderModule#compile.
     *
     * @typedef {object} ShaderModuleCompileResult
     * @property {string} statements - Statements (GLSL) emitted into the generated function body.
     */

    const DiagnosticBag = $.FlexRenderer.DiagnosticBag;

    const logDiagnostics = $.FlexRenderer.logDiagnostics;

    // const VALID_PARAM_TYPES = new Set([
    //     "boolean",
    //     "integer",
    //     "number",
    //     "string",
    //     "array",
    // ]);
    //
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
     * @type {WeakMap<typeof ShaderModule, Params>}
     */
    const _defaultParamsCache = new WeakMap();

    /**
     * Abstract base class for shader modules.
     *
     * @abstract
     */
    class ShaderModule {
        /**
         * Create a module instance.
         *
         * @param {string} id - Validated ID from the graph configuration.
         * @param {string} uid - Stable GLSL-safe module UID.
         * @param {Params} params - Validated module instance parameters from the graph configuration.
         */
        constructor(id, uid, params) {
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
             * @type {Ports}
             */
            this._inputPorts = this.constructor.resolveInputPorts(this._params);

            /**
             * @private
             * @type {Ports}
             */
            this._outputPorts = this.constructor.resolveOutputPorts(this._params);

            /**
             * @private
             * @type {SourceSlots}
             */
            this._sourceSlots = this.constructor.resolveSourceSlots(this._params);
        }

        /**
         * Helper to keep the name in logs and errors consistent.
         *
         * @type {string}
         */
        static get nameForLogs() {
            return "ShaderModule";
        }

        /**
         * Registered module type.
         *
         * Override REQUIRED.
         *
         * The returned value is the stable public identifier used in graph node configurations.
         * It should be unique among registered ShaderModules.
         *
         * @abstract
         * @returns {string} Unique registered module type.
         * @throws {Error} Thrown by the base implementation.
         */
        static type() {
            throw new Error(`{${this.nameForLogs}.type()} must be implemented.`);
        }

        /**
         * Human-readable display name for the module.
         *
         * Override RECOMMENDED.
         *
         * @returns {string}
         */
        static name() {
            return this.type();
        }

        /**
         * Human-readable description of the module.
         *
         * Override RECOMMENDED.
         *
         * @returns {string}
         */
        static description() {
            return "";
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
         * Returns input port declarations based on supplied parameters.
         *
         * Override REQUIRED.
         *
         * Declares what input ports a module instance with the given parameters exposes.
         * Return an empty `Map` if the module instance does not expose any input ports.
         *
         * @abstract
         * @param {Params} params - Validated module instance parameters.
         * @returns {Ports} Input port declarations keyed by port name.
         * @throws {Error} Thrown by the base implementation.
         */
        static resolveInputPorts(params) {
            throw new Error(`{${this.nameForLogs}.resolveInputPorts()} must be implemented.`);
        }

        /**
         * Returns output port declarations based on supplied parameters.
         *
         * Override REQUIRED.
         *
         * Declares what output ports a module instance with the given parameters exposes.
         * Return an empty `Map` if the module instance does not expose any output ports.
         *
         * @abstract
         * @param {Params} params - Validated module instance parameters.
         * @returns {Ports} Output port declarations keyed by port name.
         * @throws {Error} Thrown by the base implementation.
         */
        static resolveOutputPorts(params) {
            throw new Error(`{${this.nameForLogs}.resolveOutputPorts()} must be implemented.`);
        }

        /**
         * Returns source slot declarations based on supplied parameters.
         *
         * Override REQUIRED.
         *
         * Declares what source slots a module instance with the given parameters exposes.
         * Return an empty `Map` if the module instance does not expose any source slots.
         *
         * @abstract
         * @param {Params} params - Validated module instance parameters.
         * @returns {SourceSlots} Source slot declarations keyed by source slot index.
         * @throws {Error} Thrown by the base implementation.
         */
        static resolveSourceSlots(params) {
            throw new Error(`{${this.nameForLogs}.resolveSourceSlots()} must be implemented.`);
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
                cached = new Map();

                for (const [paramName, paramSchema] of this.paramSchemas().entries()) {
                    if (Object.hasOwn(paramSchema, "default")) {
                        cached.set(paramName, paramSchema.default);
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
         * Does not copy. Do NOT modify.
         *
         * @type {Readonly<Params>}
         */
        get params() {
            return this._params;
        }

        /**
         * Module instance input port declarations.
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
         * Module instance output port declarations.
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
         * Module instance source slot declarations.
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
         * Returns extra GLSL definitions to be emitted into the fragment shader's global scope.
         *
         * Override OPTIONAL.
         *
         * Use this for helper functions, constants, structs, or shared GLSL declarations
         * required by `compile()`. Emitted symbol names must avoid collisions with
         * other modules; include `this.uid` when practical.
         *
         * @returns {string} GLSL definitions, or an empty string.
         */
        getGlobalScopeDefinitions() {
            return "";
        }

        /**
         * Compile this module into GLSL statements.
         *
         * Override REQUIRED.
         *
         * @abstract
         * @param {*} context - Module compile context.
         * @returns {ShaderModuleCompileResult} GLSL statements.
         * @throws {Error} Thrown by the base implementation.
         */
        compile(context) {
            throw new Error(`{${this.constructor.nameForLogs}.compile()} must be implemented.`);
        }
    }

    /**
     * Abstract base class for shader modules.
     *
     * @abstract
     * @memberof OpenSeadragon.FlexRenderer
     */
    $.FlexRenderer.ShaderModule = ShaderModule;


    const _SHADER_MODULE_REQUIRED_STATIC_OVERRIDES = Object.freeze(["type", "paramSchemas", "resolveInputPorts", "resolveOutputPorts", "resolveSourceSlots"]);

    const _SHADER_MODULE_REQUIRED_INSTANCE_OVERRIDES = Object.freeze(["compile"]);


    /**
     * A registry for ShaderModule classes.
     */
    class ShaderModuleClassRegistry {
        /**
         * Helper to keep the name in logs and errors consistent.
         *
         * @type {string}
         */
        static get nameForLogs() {
            return "ShaderModuleClassRegistry";
        }

        /**
         * Registers a ShaderModule class.
         *
         * If there is a class already registered under the same type as `ShaderModuleClass.type()`, it will be overwritten.
         *
         * @param {*} ShaderModuleClass - ShaderModule class to be registered.
         * @param {object} [options]
         * @param {boolean} [options.log=true] - Whether diagnostics should be logged.
         * @returns {{registered: boolean, diagnostics: DiagnosticBag}} `registered` is `true` if `ShaderModuleClass` was registered; `false` if it was rejected.
         */
        static register(ShaderModuleClass, { log = true } = {}) {
            const output = {
                registered: false,
                diagnostics: new DiagnosticBag(),
            };

            const type = ShaderModuleClassRegistry._parseShaderModuleClass(ShaderModuleClass, output.diagnostics);

            if (type !== null) {
                const registered = ShaderModuleClassRegistry._modules.get(type);

                if (registered !== undefined && registered !== ShaderModuleClass) {
                    output.diagnostics.warning(
                        "duplicate-shader-module-class-type",
                        `A ShaderModule class with type '${type}' is already registered and will be overwritten.`,
                        {
                            source: ShaderModuleClassRegistry.nameForLogs,
                            details: {
                                type: type,
                            }
                        },
                    );
                }

                ShaderModuleClassRegistry._modules.set(type, ShaderModuleClass);

                output.registered = true;
            }

            if (log) {
                logDiagnostics(output.diagnostics);
            }

            return output;
        }

        /**
         * Returns a registered ShaderModule class by its type.
         *
         * @param {string} type - The output of `type()` of the desired ShaderModule class.
         * @returns {typeof ShaderModule | undefined}
         */
        static get(type) {
            return ShaderModuleClassRegistry._modules.get(type);
        }

        /**
         * Returns all registered ShaderModule class types.
         *
         * @returns {Array<string>}
         */
        static availableTypes() {
            return Array.from(ShaderModuleClassRegistry._modules.keys());
        }

        /**
         * Returns all registered ShaderModule classes.
         *
         * @returns {Array<typeof ShaderModule>}
         */
        static availableShaderModules() {
            return Array.from(ShaderModuleClassRegistry._modules.values());
        }

        /**
         * @private
         * @param {*} ShaderModuleClass
         * @param {DiagnosticBag} diagnostics
         * @returns {string | null} Type string returned by `ShaderModuleClass.type()` on success, `null` otherwise.
         */
        static _parseShaderModuleClass(ShaderModuleClass, diagnostics) {
            if (typeof ShaderModuleClass !== "function" || !(ShaderModuleClass.prototype instanceof ShaderModule)) {
                diagnostics.error(
                    "shader-module-class-invalid-type",
                    `{ShaderModuleClass} must be a class extending ShaderModule.`,
                    {
                        source: ShaderModuleClassRegistry.nameForLogs,
                    }
                );
                return null;
            }

            let missingRequiredOverride = false;

            for (const method of _SHADER_MODULE_REQUIRED_STATIC_OVERRIDES) {
                if (ShaderModuleClass[method] === ShaderModule[method]) {
                    diagnostics.error(
                        "shader-module-class-missing-override",
                        `{${ShaderModuleClass.nameForLogs}.${method}()} must be overridden.`,
                        {
                            source: ShaderModuleClassRegistry.nameForLogs,
                            details: {
                                method: method,
                            },
                        },
                    );

                    missingRequiredOverride = true;
                }
            }

            for (const method of _SHADER_MODULE_REQUIRED_INSTANCE_OVERRIDES) {
                if (ShaderModuleClass.prototype[method] === ShaderModule.prototype[method]) {
                    diagnostics.error(
                        "shader-module-class-missing-override",
                        `{${ShaderModuleClass.nameForLogs}.${method}()} must be overridden.`,
                        {
                            source: ShaderModuleClassRegistry.nameForLogs,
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
                type = ShaderModuleClass.type();
            } catch (e) {
                diagnostics.error(
                    "shader-module-class-type-threw",
                    `{${ShaderModuleClass.nameForLogs}.type()} threw an error.`,
                    {
                        source: ShaderModuleClassRegistry.nameForLogs,
                        details: {
                            error: e,
                        },
                    },
                );
                return null;
            }

            if (typeof type !== "string" || type.length === 0) {
                diagnostics.error(
                    "shader-module-class-type-invalid-value",
                    `{${ShaderModuleClass.nameForLogs}.type()} must return a non-empty string.`,
                    {
                        source: ShaderModuleClassRegistry.nameForLogs,
                    }
                );
                return null;
            }

            // let paramSchemas;

            try {
                ShaderModuleClass.paramSchemas();
                // paramSchemas = ShaderModuleClass.paramSchemas();
            } catch (e) {
                diagnostics.error(
                    "shader-module-class-param-schemas-threw",
                    `{${ShaderModuleClass.nameForLogs}.paramSchemas()} threw an error.`,
                    {
                        source: ShaderModuleClassRegistry.nameForLogs,
                        details: {
                            type: type,
                            error: e,
                        },
                    },
                );
                return null;
            }

            return type;
        }
    }

    /**
     * Registered ShaderModule classes keyed by their `type()` output.
     *
     * @private
     * @type {Map<string, (typeof ShaderModule)>}
     */
    ShaderModuleClassRegistry._modules = new Map();

    /**
     * A registry for ShaderModule classes.
     *
     * @memberof OpenSeadragon.FlexRenderer
     */
    $.FlexRenderer.ShaderModuleClassRegistry = ShaderModuleClassRegistry;

})(OpenSeadragon);
