(function($) {

    /**
     * @typedef {object} ProfilerOptions
     * @property {boolean} [gpu=true] - Use EXT_disjoint_timer_query_webgl2 when available.
     * @property {boolean} [sync=false] - Insert timed gl.finish() calls for exact pass totals and inherited wait. Slows rendering; numbers are not comparable with normal mode.
     * @property {number} [historySize=300] - Frame records kept per renderer.
     * @property {function(): number} [now] - Clock override, for tests. Defaults to performance.now.
     */

    /**
     * Why a GPU reading is null:
     * - `"pending"` the timer query has not resolved yet (results arrive 1+ frames late);
     * - `"unsupported"` the context has no EXT_disjoint_timer_query_webgl2;
     * - `"disabled"` the profiler was created with `gpu: false`;
     * - `"disjoint"` the GPU reported a disjoint event, so the result is unreliable;
     * - `"overlap"` another timer query was active on the context (queries cannot nest);
     * - `"context-lost"` the context was lost before the result arrived;
     * - `"timeout"` the result never became available and the query was dropped;
     * - `"released"` the query pool was destroyed with the renderer;
     * - `"none"` the frame had no GPU-timed work; `"skipped"` the frame was skipped.
     *
     * @typedef {"pending" | "unsupported" | "disabled" | "disjoint" | "overlap" | "context-lost" | "timeout" | "released" | "none" | "skipped"} ProfileGpuMissing
     */

    /**
     * CPU and GPU time of a region of the frame that is not a pass ("frame-setup", "target-clear").
     *
     * @typedef {object} RegionTiming
     * @property {number} cpu - Main-thread time in ms, excluding time blocked on the GPU.
     * @property {number | null} gpu - GPU execution time in ms; null when not (yet) known.
     * @property {ProfileGpuMissing | null} gpuMissing - Why `gpu` is null; null when it is known.
     */

    /**
     * Timing of one render pass ("first-pass", "second-pass").
     *
     * @typedef {object} PassTiming
     * @property {number} cpu - Main-thread submission time in ms, excluding time blocked on the GPU.
     * @property {number | null} gpu - GPU execution time in ms; null when not (yet) known.
     * @property {ProfileGpuMissing | null} gpuMissing - Why `gpu` is null; null when it is known.
     * @property {number | null} total - Sync mode only: pass start to GPU completion (cpu + wait).
     * @property {number | null} wait - Sync mode only: duration of the gl.finish() after the pass.
     * @property {boolean} programLoaded - The program's one-off load ran in this pass, i.e. the first frame after a rebuild. Exclude these from steady-state numbers.
     */

    /**
     * Shared-context presentation transfer (render target -> presentation canvas).
     *
     * @typedef {object} PresentTiming
     * @property {number} cpu - Main-thread time of the whole transfer, excluding the readPixels wait.
     * @property {number} readPixels - Time blocked in readPixels: GPU drain + transfer in normal mode, transfer only in sync mode (the second pass has already been drained).
     * @property {number} flip - CPU time of the row flip.
     * @property {number} putImageData - CPU time of filling the ImageData and putImageData().
     * @property {number} pixels - Pixels presented (width x height), for ms-per-megapixel figures.
     */

    /**
     * One recorded frame. Times are in milliseconds.
     *
     * @typedef {object} ProfileFrame
     * @property {number} id
     * @property {"render" | "standalone"} kind - "standalone": a pass or presentation entry point called outside render().
     * @property {"normal" | "sync"} mode
     * @property {"rendered" | "skipped-busy" | "skipped-context-lost" | "error"} outcome
     * @property {string | null} busyWith - Busy skips only: uniqueId of the renderer that held the shared context.
     * @property {number} start - Start time on the profiler clock.
     * @property {number} total - Wall-clock duration.
     * @property {number} cpu - `total - blocked`.
     * @property {number | null} gpu - Sum of this frame's GPU-timed work; null until every query resolved.
     * @property {ProfileGpuMissing | null} gpuMissing - Why `gpu` is null.
     * @property {number} blocked - Time the CPU spent waiting for the GPU.
     * @property {Object<string, number>} blockedBy - Blocked time by cause: "finish", "readPixels", "inherited-wait", "pass-sync".
     * @property {number | null} overlap - `cpu + gpu - total`, once `gpu` is known: how much CPU and GPU worked in parallel.
     * @property {number} unattributedCpu - CPU time outside every timed region, span and pass.
     * @property {Object<string, PassTiming>} passes - Keyed "first-pass", "second-pass".
     * @property {Object<string, RegionTiming>} regions - Keyed "frame-setup", "target-clear".
     * @property {PresentTiming | null} present - Shared context only.
     * @property {boolean} wasContextShared - Rendered through a shared WebGL context.
     * @property {boolean} wasDebugEnabled - `debug` was on; its per-frame readbacks distort the timings.
     */

    /**
     * @typedef {object} ProfileExport
     * @property {string} createdAt - ISO timestamp.
     * @property {object} environment - Renderer, context and device description.
     * @property {"normal" | "sync"} mode
     * @property {boolean} gpuEnabled
     * @property {boolean} gpuSupported
     * @property {number} historySize
     * @property {number} frameCount
     * @property {Array<ProfileFrame>} frames
     */

    /**
     * Render timing profiler for one FlexRenderer.
     *
     * Measures frame, pass, region and presentation time on three axes: CPU time
     * (main-thread submission), GPU time (timer queries, when the context supports them) and
     * time the CPU spent blocked waiting for the GPU. Everything is recorded per frame into a ring buffer.
     *
     * Four primitives, used by FlexRenderer and the WebGL2 presentation transfer:
     * - `spanBegin/spanEnd`: CPU time only;
     * - `regionBegin/regionEnd`: CPU time and one GPU timer query;
     * - `passBegin/passEnd`: a region, plus a timed gl.finish() in sync mode;
     * - `block/unblock`: time spent waiting for the GPU (finish, readPixels).
     *
     * CPU readings never include blocked time: a span opened around a readPixels reports work around it, not the wait.
     *
     * GPU queries are owned by the context, not the renderer: their pool lives on the shared
     * context entry in shared-context mode, so every renderer on the context shares one pool
     * and one disjoint check (reading GPU_DISJOINT_EXT clears it).
     *
     * Load this file before flex-renderer.js and flex-webgl2.js: both read `$.Profiler` once,
     * when they load.
     *
     * @memberof OpenSeadragon
     */
    class Profiler {
        /**
         * Create a profiler for one renderer.
         *
         * @param {OpenSeadragon.FlexRenderer} renderer - Renderer whose frames are recorded.
         * @param {ProfilerOptions} [options] - Profiler options; omitted members use their defaults.
         */
        constructor(renderer, options = undefined) {
            this.renderer = renderer;
            this.gl = renderer.gl;
            this.options = Profiler.normalizeOptions(options);
            this.mode = this.options.sync ? "sync" : "normal";

            this._now = this.options.now;
            this._frames = [];
            this._frameSeed = 0;
            this._frame = null;

            // Open spans, regions and passes, innermost last.
            this._stack = [];

            // Monotonic total of blocked time; spans subtract the part added while they were open.
            this._blockedTotal = 0;
            this._blockName = null;
            this._blockStart = 0;

            this._destroyed = false;
        }

        /**
         * Fill in defaults. Idempotent, so normalized options can be passed back in.
         *
         * @param {ProfilerOptions | undefined} options
         * @returns {{gpu: boolean, sync: boolean, historySize: number, now: function(): number}}
         */
        static normalizeOptions(options) {
            const source = options && typeof options === "object" ? options : {};
            const historySize = Math.floor(Number(source.historySize));

            return {
                gpu: source.gpu !== false,
                sync: source.sync === true,
                historySize: Number.isFinite(historySize) && historySize > 0 ? historySize : 300,
                now: typeof source.now === "function" ? source.now : Profiler._defaultNow,
            };
        }

        /**
         * @private
         * @returns {number}
         */
        static _defaultNow() {
            return performance.now();
        }

        /**
         * Whether this profiler already runs with the given normalized options.
         *
         * @param {{gpu: boolean, sync: boolean, historySize: number, now: function(): number}} normalized
         * @returns {boolean}
         */
        hasOptions(normalized) {
            const own = this.options;
            return own.gpu === normalized.gpu &&
                own.sync === normalized.sync &&
                own.historySize === normalized.historySize &&
                own.now === normalized.now;
        }

        // FRAME LIFECYCLE

        /**
         * Open a frame record. Also collects GPU results that became available since the
         * previous frame on this context.
         *
         * @param {"render" | "standalone"} kind
         * @returns {boolean} False if a frame is already open (the caller must not end it).
         */
        beginFrame(kind) {
            if (this._destroyed || this._frame) {
                return false;
            }

            if (this.options.gpu) {
                const state = this._gpuState();
                if (state) {
                    state.frameCounter++;
                    Profiler.collectGpu(state);
                }
            }

            const renderer = this.renderer;
            this._frame = {
                id: ++this._frameSeed,
                kind: kind,
                mode: this.mode,
                outcome: Profiler.OUTCOME_RENDERED,
                busyWith: null,
                start: this._now(),
                total: 0,
                cpu: 0,
                gpu: null,
                gpuMissing: Profiler.GPU_PENDING,
                blocked: 0,
                blockedBy: {},
                overlap: null,
                unattributedCpu: 0,
                passes: {},
                regions: {},
                present: null,
                wasContextShared: !!renderer._sharedContextEntry,
                wasDebugEnabled: !!renderer.debug,

                // Bookkeeping, stripped from every copy handed out.
                _topLevelCpu: 0,
                _gpuPending: 0,
                _ended: false,
            };
            return true;
        }

        /**
         * Close the open frame and store it.
         *
         * Spans still open here mean an exception skipped their end call; they are closed
         * (ending any GPU query they hold, so the next frame can begin one) and the frame is
         * marked as an error.
         *
         * @param {boolean} [failed=false] - The frame did not complete; marks a "rendered" outcome as "error" but keeps a recorded skip outcome.
         */
        endFrame(failed = false) {
            const frame = this._frame;
            if (!frame) {
                return;
            }

            if (this._stack.length) {
                failed = true;
                while (this._stack.length) {
                    this._closeTop();
                }
            }

            if (this._blockName !== null) {
                this.unblock();
            }

            if (failed && frame.outcome === Profiler.OUTCOME_RENDERED) {
                frame.outcome = Profiler.OUTCOME_ERROR;
            }

            frame.total = this._now() - frame.start;
            frame.cpu = frame.total - frame.blocked;
            frame.unattributedCpu = frame.cpu - frame._topLevelCpu;
            frame._ended = true;
            this._frame = null;

            if (frame._gpuPending === 0) {
                Profiler._finalizeFrameGpu(frame);
            }

            this._frames.push(frame);
            if (this._frames.length > this.options.historySize) {
                this._frames.shift();
            }
        }

        /**
         * Record why a frame did not render.
         *
         * @param {"skipped-busy" | "skipped-context-lost" | "error"} outcome
         * @param {OpenSeadragon.FlexRenderer} [activeRenderer] - Busy skips: the renderer holding the shared context.
         */
        setOutcome(outcome, activeRenderer = undefined) {
            const frame = this._frame;
            if (!frame) {
                return;
            }
            frame.outcome = outcome;
            if (activeRenderer) {
                frame.busyWith = activeRenderer.uniqueId || null;
            }
        }

        // PRIMITIVES

        /**
         * Start a CPU-only span. Known names: SPAN_PRESENT, SPAN_PRESENT_FLIP,
         * SPAN_PRESENT_PUT_IMAGE_DATA.
         *
         * @param {string} name
         */
        spanBegin(name) {
            if (this._frame) {
                this._open(Profiler.ENTRY_SPAN, name, null, false);
            }
        }

        /**
         * @param {string} name - The name passed to spanBegin.
         */
        spanEnd(name) {
            this._closeUntil(name);
        }

        /**
         * Start a region timed on CPU and GPU. Known names: REGION_FRAME_SETUP, REGION_TARGET_CLEAR.
         *
         * @param {string} name
         */
        regionBegin(name) {
            const frame = this._frame;
            if (!frame) {
                return;
            }
            const target = frame.regions[name] || (frame.regions[name] = Profiler._createTiming(false, false));
            this._open(Profiler.ENTRY_REGION, name, target, true);
        }

        /**
         * @param {string} name - The name passed to regionBegin.
         */
        regionEnd(name) {
            this._closeUntil(name);
        }

        /**
         * Start a render pass. Opens a standalone frame when no frame is open, so passes
         * called outside render() are recorded too.
         *
         * @param {string} name - PASS_FIRST or PASS_SECOND.
         */
        passBegin(name) {
            if (this._destroyed) {
                return;
            }

            const ownsFrame = this._frame ? false : this.beginFrame(Profiler.KIND_STANDALONE);
            const frame = this._frame;
            if (!frame) {
                return;
            }

            const target = frame.passes[name] ||
                (frame.passes[name] = Profiler._createTiming(true, this.options.sync));
            const entry = this._open(Profiler.ENTRY_PASS, name, target, true);
            entry.ownsFrame = ownsFrame;
        }

        /**
         * End a render pass. In sync mode, waits for the GPU to finish the pass first, which
         * fills `wait` and `total`.
         *
         * @param {string} name - The name passed to passBegin.
         * @param {boolean} [failed=false] - The pass threw; only used for a standalone frame.
         */
        passEnd(name, failed = false) {
            const entry = this._closeUntil(name);
            if (!entry) {
                return;
            }

            if (this.options.sync && entry.kind === Profiler.ENTRY_PASS) {
                // The GPU query is already closed, so the wait is not part of the pass's GPU time.
                this.block(Profiler.BLOCK_PASS_SYNC);
                this.gl.finish();
                const wait = this.unblock();
                entry.target.wait += wait;
                entry.target.total += entry.cpu + wait;
            }

            if (entry.ownsFrame) {
                this.endFrame(failed);
            }
        }

        /**
         * Mark a property of an open frame's pass, e.g. `programLoaded`.
         *
         * @param {string} name - Pass name.
         * @param {string} key
         * @param {*} value
         */
        markPass(name, key, value) {
            const pass = this._frame && this._frame.passes[name];
            if (pass) {
                pass[key] = value;
            }
        }

        /**
         * Start timing a call that makes the CPU wait for the GPU. Blocks do not nest; a
         * block started while another is open is ignored.
         *
         * @param {string} name - BLOCK_FINISH, BLOCK_READ_PIXELS, BLOCK_INHERITED_WAIT or BLOCK_PASS_SYNC.
         */
        block(name) {
            if (!this._frame || this._blockName !== null) {
                return;
            }
            this._blockName = name;
            this._blockStart = this._now();
        }

        /**
         * Stop timing the call started with block().
         *
         * @returns {number} The blocked duration in ms, 0 when nothing was open.
         */
        unblock() {
            const name = this._blockName;
            if (name === null) {
                return 0;
            }
            this._blockName = null;

            const duration = this._now() - this._blockStart;
            this._blockedTotal += duration;

            const frame = this._frame;
            if (frame) {
                frame.blocked += duration;
                frame.blockedBy[name] = (frame.blockedBy[name] || 0) + duration;
                if (name === Profiler.BLOCK_READ_PIXELS) {
                    this._present(frame).readPixels += duration;
                }
            }
            return duration;
        }

        /**
         * Sync mode only: wait for GPU work queued before this frame started and record the
         * wait as "inherited-wait". A no-op in normal mode.
         */
        inheritedWait() {
            if (!this.options.sync || !this._frame) {
                return;
            }
            this.block(Profiler.BLOCK_INHERITED_WAIT);
            this.gl.finish();
            this.unblock();
        }

        /**
         * Record the pixel count of a presentation transfer.
         *
         * @param {number} pixels
         */
        presentPixels(pixels) {
            if (this._frame) {
                this._present(this._frame).pixels += Number(pixels) || 0;
            }
        }

        // RESULTS

        /**
         * Collect GPU results that became available on this profiler's context.
         */
        collect() {
            if (this.options.gpu) {
                Profiler.collectGpu(this._gpuState());
            }
        }

        /**
         * @returns {Array<ProfileFrame>} JSON-safe copies, oldest first.
         */
        getFrames() {
            this.collect();
            return Profiler._jsonCopy(this._frames);
        }

        /**
         * @returns {ProfileExport}
         */
        export() {
            // Same collection getFrames() does, so pending GPU results are included.
            this.collect();
            const frames = Profiler._jsonCopy(this._frames);

            return {
                createdAt: new Date().toISOString(),
                environment: this._environment(),
                mode: this.mode,
                gpuEnabled: this.options.gpu,
                gpuSupported: this.options.gpu ? !!this._gpuState() : false,
                historySize: this.options.historySize,
                frameCount: frames.length,
                frames: frames,
            };
        }

        /**
         * Drop recorded frames; options and mode are kept.
         */
        reset() {
            this._frames = [];
        }

        /**
         * Stop recording. The GPU query pool is left alone: it belongs to the context and is
         * released by FlexRenderer#destroy. Queries still pending resolve into frame records
         * nobody reads any more, which is harmless.
         */
        destroy() {
            if (this._frame) {
                this.endFrame(true);
            }
            this._destroyed = true;
            this._frames = [];
        }

        // GPU QUERY POOL (context-owned)

        /**
         * The query pool of this profiler's context, created on first use; null when the
         * context does not support timer queries.
         *
         * @private
         * @returns {object | null}
         */
        _gpuState() {
            const renderer = this.renderer;
            const slot = renderer._sharedContextEntry || renderer;

            if (slot.__profilerGpu === undefined) {
                const gl = this.gl;

                let ext = null;
                try {
                    ext = typeof gl.createQuery === "function" ? gl.getExtension("EXT_disjoint_timer_query_webgl2") : null;
                } catch (e) {
                    ext = null;
                }

                slot.__profilerGpu = ext ? {
                    gl: gl,
                    ext: ext,
                    free: [],
                    pending: [],
                    active: null,
                    frameCounter: 0,
                } : null;
            }

            return slot.__profilerGpu;
        }

        /**
         * Begin a timer query for `target`, or record why there is none.
         *
         * @private
         * @param {object} target - Timing record to fill.
         * @returns {object | null} Pending entry, null when no query was started.
         */
        _gpuBegin(target) {
            if (!this.options.gpu) {
                Profiler._failTarget(target, Profiler.GPU_DISABLED);
                return null;
            }

            const state = this._gpuState();
            if (!state) {
                Profiler._failTarget(target, Profiler.GPU_UNSUPPORTED);
                return null;
            }

            const gl = state.gl;
            if (gl.isContextLost()) {
                Profiler._failTarget(target, Profiler.GPU_CONTEXT_LOST);
                return null;
            }

            if (state.active) {
                Profiler._failTarget(target, Profiler.GPU_OVERLAP);
                return null;
            }

            const query = state.free.pop() || gl.createQuery();
            if (!query) {
                Profiler._failTarget(target, Profiler.GPU_UNSUPPORTED);
                return null;
            }

            gl.beginQuery(state.ext.TIME_ELAPSED_EXT, query);

            const entry = {
                query: query,
                record: this._frame,
                target: target,
                stamp: state.frameCounter,
                disjoint: false,
            };
            state.active = entry;
            target._pending++;
            this._frame._gpuPending++;
            if (!target._gpuFailed) {
                target.gpuMissing = Profiler.GPU_PENDING;
            }
            return entry;
        }

        /**
         * End the timer query started by _gpuBegin.
         *
         * @private
         * @param {object | null} entry
         */
        _gpuEnd(entry) {
            if (!entry) {
                return;
            }
            const state = this._gpuState();
            if (!state || state.active !== entry) {
                return;
            }
            state.gl.endQuery(state.ext.TIME_ELAPSED_EXT);
            state.active = null;
            state.pending.push(entry);
        }

        /**
         * Resolve every pending query whose result is available, in submission order.
         * Results are written into frame records that may already be stored.
         *
         * @param {object | null} state - Query pool.
         */
        static collectGpu(state) {
            if (!state || !state.pending.length) {
                return;
            }

            const gl = state.gl;
            if (gl.isContextLost()) {
                Profiler._dropPool(state, Profiler.GPU_CONTEXT_LOST);
                return;
            }

            // Reading the flag clears it, which is why one pool serves the whole context. A
            // disjoint event invalidates every query that was in flight across it.
            if (gl.getParameter(state.ext.GPU_DISJOINT_EXT)) {
                for (const entry of state.pending) {
                    entry.disjoint = true;
                }
            }

            let done = 0;
            for (; done < state.pending.length; done++) {
                const entry = state.pending[done];

                if (!gl.getQueryParameter(entry.query, gl.QUERY_RESULT_AVAILABLE)) {
                    if (state.frameCounter - entry.stamp > Profiler.STALE_FRAMES) {
                        gl.deleteQuery(entry.query);
                        Profiler._resolveEntry(entry, null, Profiler.GPU_TIMEOUT);
                        continue;
                    }
                    break;
                }

                if (entry.disjoint) {
                    Profiler._resolveEntry(entry, null, Profiler.GPU_DISJOINT);
                } else {
                    // Nanoseconds -> milliseconds.
                    Profiler._resolveEntry(entry, gl.getQueryParameter(entry.query, gl.QUERY_RESULT) / 1e6, null);
                }
                state.free.push(entry.query);
            }

            state.pending.splice(0, done);
        }

        /**
         * Resolve everything pending on a context slot with `reason`, without touching GL.
         * Used when the context is lost: the query objects are gone with it.
         *
         * @param {object} slot - FlexRenderer instance or shared-context entry.
         * @param {ProfileGpuMissing} reason
         */
        static dropGpuState(slot, reason) {
            const state = slot && slot.__profilerGpu;
            if (state) {
                Profiler._dropPool(state, reason);
            }
        }

        /**
         * Delete a context slot's query pool. Called by FlexRenderer#destroy for a private
         * context, and with the last renderer of a shared one.
         *
         * @param {object} slot - FlexRenderer instance or shared-context entry.
         */
        static releaseGpuState(slot) {
            const state = slot && slot.__profilerGpu;
            if (!state) {
                if (slot) {
                    slot.__profilerGpu = undefined;
                }
                return;
            }

            const gl = state.gl;
            if (!gl.isContextLost()) {
                if (state.active) {
                    gl.endQuery(state.ext.TIME_ELAPSED_EXT);
                }
                for (const query of state.free) {
                    gl.deleteQuery(query);
                }
                for (const entry of state.pending) {
                    gl.deleteQuery(entry.query);
                }
                if (state.active) {
                    gl.deleteQuery(state.active.query);
                }
            }

            Profiler._dropPool(state, Profiler.GPU_RELEASED);
            slot.__profilerGpu = undefined;
        }

        /**
         * @private
         * @param {object} state
         * @param {ProfileGpuMissing} reason
         */
        static _dropPool(state, reason) {
            const entries = state.pending.slice();
            if (state.active) {
                entries.push(state.active);
            }
            state.pending = [];
            state.active = null;
            state.free = [];

            for (const entry of entries) {
                Profiler._resolveEntry(entry, null, reason);
            }
        }

        /**
         * @private
         * @param {object} entry
         * @param {number | null} ms
         * @param {ProfileGpuMissing | null} reason
         */
        static _resolveEntry(entry, ms, reason) {
            const target = entry.target;
            target._pending--;

            if (ms === null) {
                target._gpuFailed = target._gpuFailed || reason;
            } else {
                target._gpuSum += ms;
            }

            if (target._pending === 0) {
                target.gpu = target._gpuFailed ? null : target._gpuSum;
                target.gpuMissing = target._gpuFailed || null;
            }

            const frame = entry.record;
            frame._gpuPending--;
            if (frame._gpuPending === 0 && frame._ended) {
                Profiler._finalizeFrameGpu(frame);
            }
        }

        /**
         * Record that `target` gets no GPU reading. Sticky: one failed query makes the whole
         * target's GPU time unknown rather than silently partial.
         *
         * @private
         * @param {object} target
         * @param {ProfileGpuMissing} reason
         */
        static _failTarget(target, reason) {
            target._gpuFailed = target._gpuFailed || reason;
            if (target._pending === 0) {
                target.gpu = null;
                target.gpuMissing = target._gpuFailed;
            }
        }

        /**
         * Derive frame-level GPU time and overlap once every query of the frame resolved.
         *
         * @private
         * @param {object} frame
         */
        static _finalizeFrameGpu(frame) {
            let sum = 0;
            let missing = null;
            let timed = false;

            for (const group of [frame.passes, frame.regions]) {
                for (const key of Object.keys(group)) {
                    const timing = group[key];
                    timed = true;
                    if (timing.gpu === null) {
                        missing = missing || timing.gpuMissing || Profiler.GPU_PENDING;
                    } else {
                        sum += timing.gpu;
                    }
                }
            }

            if (!timed) {
                frame.gpu = null;
                frame.gpuMissing = frame.outcome === Profiler.OUTCOME_SKIPPED_BUSY ||
                frame.outcome === Profiler.OUTCOME_SKIPPED_CONTEXT_LOST ?
                    Profiler.GPU_SKIPPED : Profiler.GPU_NONE;
                return;
            }

            if (missing) {
                frame.gpu = null;
                frame.gpuMissing = missing;
                return;
            }

            frame.gpu = sum;
            frame.gpuMissing = null;
            frame.overlap = frame.cpu + sum - frame.total;
        }

        // SPAN STACK

        /**
         * @private
         * @param {string} kind - ENTRY_SPAN, ENTRY_REGION or ENTRY_PASS.
         * @param {string} name
         * @param {object | null} target - Timing record (null for spans).
         * @param {boolean} withGpu
         * @returns {object} Stack entry.
         */
        _open(kind, name, target, withGpu) {
            const entry = {
                kind: kind,
                name: name,
                target: target,
                topLevel: this._stack.length === 0,
                t0: this._now(),
                blocked0: this._blockedTotal,
                query: null,
                cpu: 0,
                ownsFrame: false,
            };
            if (withGpu) {
                entry.query = this._gpuBegin(target);
            }
            this._stack.push(entry);
            return entry;
        }

        /**
         * Close entries from the top until one named `name` is closed. Entries above it were
         * left open by an exception and are closed on the way.
         *
         * @private
         * @param {string} name
         * @returns {object | null} The closed entry, null if no entry had that name.
         */
        _closeUntil(name) {
            let found = false;
            for (const entry of this._stack) {
                if (entry.name === name) {
                    found = true;
                    break;
                }
            }
            if (!found) {
                return null;
            }

            while (this._stack.length) {
                const entry = this._closeTop();
                if (entry.name === name) {
                    return entry;
                }
            }
            return null;
        }

        /**
         * @private
         * @returns {object} The closed entry.
         */
        _closeTop() {
            const entry = this._stack.pop();
            this._gpuEnd(entry.query);

            const elapsed = this._now() - entry.t0;
            const cpu = elapsed - (this._blockedTotal - entry.blocked0);
            entry.cpu = cpu;

            const frame = this._frame;
            if (frame) {
                if (entry.target) {
                    entry.target.cpu += cpu;
                } else {
                    this._recordSpan(frame, entry.name, cpu);
                }
                if (entry.topLevel) {
                    frame._topLevelCpu += cpu;
                }
            }
            return entry;
        }

        /**
         * @private
         * @param {object} frame
         * @param {string} name
         * @param {number} cpu
         */
        _recordSpan(frame, name, cpu) {
            switch (name) {
                case Profiler.SPAN_PRESENT:
                    this._present(frame).cpu += cpu;
                    break;
                case Profiler.SPAN_PRESENT_FLIP:
                    this._present(frame).flip += cpu;
                    break;
                case Profiler.SPAN_PRESENT_PUT_IMAGE_DATA:
                    this._present(frame).putImageData += cpu;
                    break;
                default:
                    // Unknown spans still count toward their parent's CPU time and, at the
                    // top level, toward attributed frame CPU; they have no field of their own.
                    break;
            }
        }

        /**
         * @private
         * @param {object} frame
         * @returns {PresentTiming}
         */
        _present(frame) {
            return frame.present || (frame.present = { cpu: 0, readPixels: 0, flip: 0, putImageData: 0, pixels: 0 });
        }

        /**
         * @private
         * @param {boolean} isPass
         * @param {boolean} sync
         * @returns {object}
         */
        static _createTiming(isPass, sync) {
            const timing = {
                cpu: 0,
                gpu: null,
                gpuMissing: Profiler.GPU_PENDING,
                _pending: 0,
                _gpuSum: 0,
                _gpuFailed: null,
            };
            if (isPass) {
                timing.total = sync ? 0 : null;
                timing.wait = sync ? 0 : null;
                timing.programLoaded = false;
            }
            return timing;
        }

        /**
         * @private
         * @param {*} value
         * @returns {*} Deep copy without bookkeeping (underscore-prefixed) keys.
         */
        static _jsonCopy(value) {
            return JSON.parse(JSON.stringify(value, (key, item) => key.charAt(0) === "_" ? undefined : item));
        }

        /**
         * @private
         * @returns {object}
         */
        _environment() {
            const renderer = this.renderer;
            const gl = this.gl;
            const entry = renderer._sharedContextEntry;
            const dims = renderer.getRenderDimensions();

            let glRenderer = null;
            let glVersion = null;
            let glUnmaskedRenderer = null;
            try {
                glRenderer = gl.getParameter(gl.RENDERER);
                glVersion = gl.getParameter(gl.VERSION);

                const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");

                if (debugInfo) {
                    glUnmaskedRenderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
                }
            } catch (e) {
                // Context lost or parameter blocked by the browser; leave as null.
            }

            let layerCount = 0;
            try {
                layerCount = renderer.getFlatShaderLayers().length;
            } catch (e) {
                layerCount = 0;
            }

            return {
                rendererId: renderer.uniqueId,
                sharedContextKey: entry ? entry.key : null,
                renderersOnContext: entry ? entry.refCount : 1,
                renderWidth: dims.width,
                renderHeight: dims.height,
                devicePixelRatio: typeof window !== "undefined" && window.devicePixelRatio ? window.devicePixelRatio : 1,
                layerCount: layerCount,
                sourceCount: dims.tiledImageCount,
                dataLayerCount: dims.levels,
                colorTargetPrecision: typeof renderer.getColorTargetPrecision === "function" ? renderer.getColorTargetPrecision() : null,
                timerQuerySupported: !!this._gpuState(),
                glRenderer: glRenderer,
                glVersion: glVersion,
                glUnmaskedRenderer: glUnmaskedRenderer,
                userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
            };
        }
    }

    // Frame kinds and outcomes
    Profiler.KIND_RENDER = "render";
    Profiler.KIND_STANDALONE = "standalone";
    Profiler.OUTCOME_RENDERED = "rendered";
    Profiler.OUTCOME_SKIPPED_BUSY = "skipped-busy";
    Profiler.OUTCOME_SKIPPED_CONTEXT_LOST = "skipped-context-lost";
    Profiler.OUTCOME_ERROR = "error";

    // Measured names
    Profiler.PASS_FIRST = "first-pass";
    Profiler.PASS_SECOND = "second-pass";
    Profiler.REGION_FRAME_SETUP = "frame-setup";
    Profiler.REGION_TARGET_CLEAR = "target-clear";
    Profiler.SPAN_PRESENT = "present";
    Profiler.SPAN_PRESENT_FLIP = "present-flip";
    Profiler.SPAN_PRESENT_PUT_IMAGE_DATA = "present-putImageData";
    Profiler.BLOCK_FINISH = "finish";
    Profiler.BLOCK_READ_PIXELS = "readPixels";
    Profiler.BLOCK_INHERITED_WAIT = "inherited-wait";
    Profiler.BLOCK_PASS_SYNC = "pass-sync";

    // GPU-missing reasons
    Profiler.GPU_PENDING = "pending";
    Profiler.GPU_UNSUPPORTED = "unsupported";
    Profiler.GPU_DISABLED = "disabled";
    Profiler.GPU_DISJOINT = "disjoint";
    Profiler.GPU_OVERLAP = "overlap";
    Profiler.GPU_CONTEXT_LOST = "context-lost";
    Profiler.GPU_TIMEOUT = "timeout";
    Profiler.GPU_RELEASED = "released";
    Profiler.GPU_NONE = "none";
    Profiler.GPU_SKIPPED = "skipped";

    // Internal
    Profiler.ENTRY_SPAN = "span";
    Profiler.ENTRY_REGION = "region";
    Profiler.ENTRY_PASS = "pass";

    /**
     * Frames a query may stay unresolved before it is dropped as "timeout".
     *
     * @type {number}
     */
    Profiler.STALE_FRAMES = 10;

    $.Profiler = Profiler;

})(OpenSeadragon);
