var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/unenv/dist/runtime/_internal/utils.mjs
// @__NO_SIDE_EFFECTS__
function createNotImplementedError(name) {
  return new Error(`[unenv] ${name} is not implemented yet!`);
}
__name(createNotImplementedError, "createNotImplementedError");
// @__NO_SIDE_EFFECTS__
function notImplemented(name) {
  const fn = /* @__PURE__ */ __name(() => {
    throw /* @__PURE__ */ createNotImplementedError(name);
  }, "fn");
  return Object.assign(fn, { __unenv__: true });
}
__name(notImplemented, "notImplemented");
// @__NO_SIDE_EFFECTS__
function notImplementedClass(name) {
  return class {
    __unenv__ = true;
    constructor() {
      throw new Error(`[unenv] ${name} is not implemented yet!`);
    }
  };
}
__name(notImplementedClass, "notImplementedClass");

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/unenv/dist/runtime/node/internal/perf_hooks/performance.mjs
var _timeOrigin = globalThis.performance?.timeOrigin ?? Date.now();
var _performanceNow = globalThis.performance?.now ? globalThis.performance.now.bind(globalThis.performance) : () => Date.now() - _timeOrigin;
var nodeTiming = {
  name: "node",
  entryType: "node",
  startTime: 0,
  duration: 0,
  nodeStart: 0,
  v8Start: 0,
  bootstrapComplete: 0,
  environment: 0,
  loopStart: 0,
  loopExit: 0,
  idleTime: 0,
  uvMetricsInfo: {
    loopCount: 0,
    events: 0,
    eventsWaiting: 0
  },
  detail: void 0,
  toJSON() {
    return this;
  }
};
var PerformanceEntry = class {
  static {
    __name(this, "PerformanceEntry");
  }
  __unenv__ = true;
  detail;
  entryType = "event";
  name;
  startTime;
  constructor(name, options) {
    this.name = name;
    this.startTime = options?.startTime || _performanceNow();
    this.detail = options?.detail;
  }
  get duration() {
    return _performanceNow() - this.startTime;
  }
  toJSON() {
    return {
      name: this.name,
      entryType: this.entryType,
      startTime: this.startTime,
      duration: this.duration,
      detail: this.detail
    };
  }
};
var PerformanceMark = class PerformanceMark2 extends PerformanceEntry {
  static {
    __name(this, "PerformanceMark");
  }
  entryType = "mark";
  constructor() {
    super(...arguments);
  }
  get duration() {
    return 0;
  }
};
var PerformanceMeasure = class extends PerformanceEntry {
  static {
    __name(this, "PerformanceMeasure");
  }
  entryType = "measure";
};
var PerformanceResourceTiming = class extends PerformanceEntry {
  static {
    __name(this, "PerformanceResourceTiming");
  }
  entryType = "resource";
  serverTiming = [];
  connectEnd = 0;
  connectStart = 0;
  decodedBodySize = 0;
  domainLookupEnd = 0;
  domainLookupStart = 0;
  encodedBodySize = 0;
  fetchStart = 0;
  initiatorType = "";
  name = "";
  nextHopProtocol = "";
  redirectEnd = 0;
  redirectStart = 0;
  requestStart = 0;
  responseEnd = 0;
  responseStart = 0;
  secureConnectionStart = 0;
  startTime = 0;
  transferSize = 0;
  workerStart = 0;
  responseStatus = 0;
};
var PerformanceObserverEntryList = class {
  static {
    __name(this, "PerformanceObserverEntryList");
  }
  __unenv__ = true;
  getEntries() {
    return [];
  }
  getEntriesByName(_name, _type) {
    return [];
  }
  getEntriesByType(type) {
    return [];
  }
};
var Performance = class {
  static {
    __name(this, "Performance");
  }
  __unenv__ = true;
  timeOrigin = _timeOrigin;
  eventCounts = /* @__PURE__ */ new Map();
  _entries = [];
  _resourceTimingBufferSize = 0;
  navigation = void 0;
  timing = void 0;
  timerify(_fn, _options) {
    throw createNotImplementedError("Performance.timerify");
  }
  get nodeTiming() {
    return nodeTiming;
  }
  eventLoopUtilization() {
    return {};
  }
  markResourceTiming() {
    return new PerformanceResourceTiming("");
  }
  onresourcetimingbufferfull = null;
  now() {
    if (this.timeOrigin === _timeOrigin) {
      return _performanceNow();
    }
    return Date.now() - this.timeOrigin;
  }
  clearMarks(markName) {
    this._entries = markName ? this._entries.filter((e) => e.name !== markName) : this._entries.filter((e) => e.entryType !== "mark");
  }
  clearMeasures(measureName) {
    this._entries = measureName ? this._entries.filter((e) => e.name !== measureName) : this._entries.filter((e) => e.entryType !== "measure");
  }
  clearResourceTimings() {
    this._entries = this._entries.filter((e) => e.entryType !== "resource" || e.entryType !== "navigation");
  }
  getEntries() {
    return this._entries;
  }
  getEntriesByName(name, type) {
    return this._entries.filter((e) => e.name === name && (!type || e.entryType === type));
  }
  getEntriesByType(type) {
    return this._entries.filter((e) => e.entryType === type);
  }
  mark(name, options) {
    const entry = new PerformanceMark(name, options);
    this._entries.push(entry);
    return entry;
  }
  measure(measureName, startOrMeasureOptions, endMark) {
    let start;
    let end;
    if (typeof startOrMeasureOptions === "string") {
      start = this.getEntriesByName(startOrMeasureOptions, "mark")[0]?.startTime;
      end = this.getEntriesByName(endMark, "mark")[0]?.startTime;
    } else {
      start = Number.parseFloat(startOrMeasureOptions?.start) || this.now();
      end = Number.parseFloat(startOrMeasureOptions?.end) || this.now();
    }
    const entry = new PerformanceMeasure(measureName, {
      startTime: start,
      detail: {
        start,
        end
      }
    });
    this._entries.push(entry);
    return entry;
  }
  setResourceTimingBufferSize(maxSize) {
    this._resourceTimingBufferSize = maxSize;
  }
  addEventListener(type, listener, options) {
    throw createNotImplementedError("Performance.addEventListener");
  }
  removeEventListener(type, listener, options) {
    throw createNotImplementedError("Performance.removeEventListener");
  }
  dispatchEvent(event) {
    throw createNotImplementedError("Performance.dispatchEvent");
  }
  toJSON() {
    return this;
  }
};
var PerformanceObserver = class {
  static {
    __name(this, "PerformanceObserver");
  }
  __unenv__ = true;
  static supportedEntryTypes = [];
  _callback = null;
  constructor(callback) {
    this._callback = callback;
  }
  takeRecords() {
    return [];
  }
  disconnect() {
    throw createNotImplementedError("PerformanceObserver.disconnect");
  }
  observe(options) {
    throw createNotImplementedError("PerformanceObserver.observe");
  }
  bind(fn) {
    return fn;
  }
  runInAsyncScope(fn, thisArg, ...args) {
    return fn.call(thisArg, ...args);
  }
  asyncId() {
    return 0;
  }
  triggerAsyncId() {
    return 0;
  }
  emitDestroy() {
    return this;
  }
};
var performance = globalThis.performance && "addEventListener" in globalThis.performance ? globalThis.performance : new Performance();

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/@cloudflare/unenv-preset/dist/runtime/polyfill/performance.mjs
if (!("__unenv__" in performance)) {
  const proto = Performance.prototype;
  for (const key of Object.getOwnPropertyNames(proto)) {
    if (key !== "constructor" && !(key in performance)) {
      const desc = Object.getOwnPropertyDescriptor(proto, key);
      if (desc) {
        Object.defineProperty(performance, key, desc);
      }
    }
  }
}
globalThis.performance = performance;
globalThis.Performance = Performance;
globalThis.PerformanceEntry = PerformanceEntry;
globalThis.PerformanceMark = PerformanceMark;
globalThis.PerformanceMeasure = PerformanceMeasure;
globalThis.PerformanceObserver = PerformanceObserver;
globalThis.PerformanceObserverEntryList = PerformanceObserverEntryList;
globalThis.PerformanceResourceTiming = PerformanceResourceTiming;

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/unenv/dist/runtime/node/console.mjs
import { Writable } from "node:stream";

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/unenv/dist/runtime/mock/noop.mjs
var noop_default = Object.assign(() => {
}, { __unenv__: true });

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/unenv/dist/runtime/node/console.mjs
var _console = globalThis.console;
var _ignoreErrors = true;
var _stderr = new Writable();
var _stdout = new Writable();
var log = _console?.log ?? noop_default;
var info = _console?.info ?? log;
var trace = _console?.trace ?? info;
var debug = _console?.debug ?? log;
var table = _console?.table ?? log;
var error = _console?.error ?? log;
var warn = _console?.warn ?? error;
var createTask = _console?.createTask ?? /* @__PURE__ */ notImplemented("console.createTask");
var clear = _console?.clear ?? noop_default;
var count = _console?.count ?? noop_default;
var countReset = _console?.countReset ?? noop_default;
var dir = _console?.dir ?? noop_default;
var dirxml = _console?.dirxml ?? noop_default;
var group = _console?.group ?? noop_default;
var groupEnd = _console?.groupEnd ?? noop_default;
var groupCollapsed = _console?.groupCollapsed ?? noop_default;
var profile = _console?.profile ?? noop_default;
var profileEnd = _console?.profileEnd ?? noop_default;
var time = _console?.time ?? noop_default;
var timeEnd = _console?.timeEnd ?? noop_default;
var timeLog = _console?.timeLog ?? noop_default;
var timeStamp = _console?.timeStamp ?? noop_default;
var Console = _console?.Console ?? /* @__PURE__ */ notImplementedClass("console.Console");
var _times = /* @__PURE__ */ new Map();
var _stdoutErrorHandler = noop_default;
var _stderrErrorHandler = noop_default;

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/@cloudflare/unenv-preset/dist/runtime/node/console.mjs
var workerdConsole = globalThis["console"];
var {
  assert,
  clear: clear2,
  // @ts-expect-error undocumented public API
  context,
  count: count2,
  countReset: countReset2,
  // @ts-expect-error undocumented public API
  createTask: createTask2,
  debug: debug2,
  dir: dir2,
  dirxml: dirxml2,
  error: error2,
  group: group2,
  groupCollapsed: groupCollapsed2,
  groupEnd: groupEnd2,
  info: info2,
  log: log2,
  profile: profile2,
  profileEnd: profileEnd2,
  table: table2,
  time: time2,
  timeEnd: timeEnd2,
  timeLog: timeLog2,
  timeStamp: timeStamp2,
  trace: trace2,
  warn: warn2
} = workerdConsole;
Object.assign(workerdConsole, {
  Console,
  _ignoreErrors,
  _stderr,
  _stderrErrorHandler,
  _stdout,
  _stdoutErrorHandler,
  _times
});
var console_default = workerdConsole;

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/wrangler/_virtual_unenv_global_polyfill-@cloudflare-unenv-preset-node-console
globalThis.console = console_default;

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/unenv/dist/runtime/node/internal/process/hrtime.mjs
var hrtime = /* @__PURE__ */ Object.assign(/* @__PURE__ */ __name(function hrtime2(startTime) {
  const now = Date.now();
  const seconds = Math.trunc(now / 1e3);
  const nanos = now % 1e3 * 1e6;
  if (startTime) {
    let diffSeconds = seconds - startTime[0];
    let diffNanos = nanos - startTime[0];
    if (diffNanos < 0) {
      diffSeconds = diffSeconds - 1;
      diffNanos = 1e9 + diffNanos;
    }
    return [diffSeconds, diffNanos];
  }
  return [seconds, nanos];
}, "hrtime"), { bigint: /* @__PURE__ */ __name(function bigint() {
  return BigInt(Date.now() * 1e6);
}, "bigint") });

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/unenv/dist/runtime/node/internal/process/process.mjs
import { EventEmitter } from "node:events";

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/unenv/dist/runtime/node/internal/tty/read-stream.mjs
var ReadStream = class {
  static {
    __name(this, "ReadStream");
  }
  fd;
  isRaw = false;
  isTTY = false;
  constructor(fd) {
    this.fd = fd;
  }
  setRawMode(mode) {
    this.isRaw = mode;
    return this;
  }
};

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/unenv/dist/runtime/node/internal/tty/write-stream.mjs
var WriteStream = class {
  static {
    __name(this, "WriteStream");
  }
  fd;
  columns = 80;
  rows = 24;
  isTTY = false;
  constructor(fd) {
    this.fd = fd;
  }
  clearLine(dir3, callback) {
    callback && callback();
    return false;
  }
  clearScreenDown(callback) {
    callback && callback();
    return false;
  }
  cursorTo(x, y, callback) {
    callback && typeof callback === "function" && callback();
    return false;
  }
  moveCursor(dx, dy, callback) {
    callback && callback();
    return false;
  }
  getColorDepth(env2) {
    return 1;
  }
  hasColors(count3, env2) {
    return false;
  }
  getWindowSize() {
    return [this.columns, this.rows];
  }
  write(str, encoding, cb) {
    if (str instanceof Uint8Array) {
      str = new TextDecoder().decode(str);
    }
    try {
      console.log(str);
    } catch {
    }
    cb && typeof cb === "function" && cb();
    return false;
  }
};

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/unenv/dist/runtime/node/internal/process/node-version.mjs
var NODE_VERSION = "22.14.0";

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/unenv/dist/runtime/node/internal/process/process.mjs
var Process = class _Process extends EventEmitter {
  static {
    __name(this, "Process");
  }
  env;
  hrtime;
  nextTick;
  constructor(impl) {
    super();
    this.env = impl.env;
    this.hrtime = impl.hrtime;
    this.nextTick = impl.nextTick;
    for (const prop of [...Object.getOwnPropertyNames(_Process.prototype), ...Object.getOwnPropertyNames(EventEmitter.prototype)]) {
      const value = this[prop];
      if (typeof value === "function") {
        this[prop] = value.bind(this);
      }
    }
  }
  // --- event emitter ---
  emitWarning(warning, type, code) {
    console.warn(`${code ? `[${code}] ` : ""}${type ? `${type}: ` : ""}${warning}`);
  }
  emit(...args) {
    return super.emit(...args);
  }
  listeners(eventName) {
    return super.listeners(eventName);
  }
  // --- stdio (lazy initializers) ---
  #stdin;
  #stdout;
  #stderr;
  get stdin() {
    return this.#stdin ??= new ReadStream(0);
  }
  get stdout() {
    return this.#stdout ??= new WriteStream(1);
  }
  get stderr() {
    return this.#stderr ??= new WriteStream(2);
  }
  // --- cwd ---
  #cwd = "/";
  chdir(cwd2) {
    this.#cwd = cwd2;
  }
  cwd() {
    return this.#cwd;
  }
  // --- dummy props and getters ---
  arch = "";
  platform = "";
  argv = [];
  argv0 = "";
  execArgv = [];
  execPath = "";
  title = "";
  pid = 200;
  ppid = 100;
  get version() {
    return `v${NODE_VERSION}`;
  }
  get versions() {
    return { node: NODE_VERSION };
  }
  get allowedNodeEnvironmentFlags() {
    return /* @__PURE__ */ new Set();
  }
  get sourceMapsEnabled() {
    return false;
  }
  get debugPort() {
    return 0;
  }
  get throwDeprecation() {
    return false;
  }
  get traceDeprecation() {
    return false;
  }
  get features() {
    return {};
  }
  get release() {
    return {};
  }
  get connected() {
    return false;
  }
  get config() {
    return {};
  }
  get moduleLoadList() {
    return [];
  }
  constrainedMemory() {
    return 0;
  }
  availableMemory() {
    return 0;
  }
  uptime() {
    return 0;
  }
  resourceUsage() {
    return {};
  }
  // --- noop methods ---
  ref() {
  }
  unref() {
  }
  // --- unimplemented methods ---
  umask() {
    throw createNotImplementedError("process.umask");
  }
  getBuiltinModule() {
    return void 0;
  }
  getActiveResourcesInfo() {
    throw createNotImplementedError("process.getActiveResourcesInfo");
  }
  exit() {
    throw createNotImplementedError("process.exit");
  }
  reallyExit() {
    throw createNotImplementedError("process.reallyExit");
  }
  kill() {
    throw createNotImplementedError("process.kill");
  }
  abort() {
    throw createNotImplementedError("process.abort");
  }
  dlopen() {
    throw createNotImplementedError("process.dlopen");
  }
  setSourceMapsEnabled() {
    throw createNotImplementedError("process.setSourceMapsEnabled");
  }
  loadEnvFile() {
    throw createNotImplementedError("process.loadEnvFile");
  }
  disconnect() {
    throw createNotImplementedError("process.disconnect");
  }
  cpuUsage() {
    throw createNotImplementedError("process.cpuUsage");
  }
  setUncaughtExceptionCaptureCallback() {
    throw createNotImplementedError("process.setUncaughtExceptionCaptureCallback");
  }
  hasUncaughtExceptionCaptureCallback() {
    throw createNotImplementedError("process.hasUncaughtExceptionCaptureCallback");
  }
  initgroups() {
    throw createNotImplementedError("process.initgroups");
  }
  openStdin() {
    throw createNotImplementedError("process.openStdin");
  }
  assert() {
    throw createNotImplementedError("process.assert");
  }
  binding() {
    throw createNotImplementedError("process.binding");
  }
  // --- attached interfaces ---
  permission = { has: /* @__PURE__ */ notImplemented("process.permission.has") };
  report = {
    directory: "",
    filename: "",
    signal: "SIGUSR2",
    compact: false,
    reportOnFatalError: false,
    reportOnSignal: false,
    reportOnUncaughtException: false,
    getReport: /* @__PURE__ */ notImplemented("process.report.getReport"),
    writeReport: /* @__PURE__ */ notImplemented("process.report.writeReport")
  };
  finalization = {
    register: /* @__PURE__ */ notImplemented("process.finalization.register"),
    unregister: /* @__PURE__ */ notImplemented("process.finalization.unregister"),
    registerBeforeExit: /* @__PURE__ */ notImplemented("process.finalization.registerBeforeExit")
  };
  memoryUsage = Object.assign(() => ({
    arrayBuffers: 0,
    rss: 0,
    external: 0,
    heapTotal: 0,
    heapUsed: 0
  }), { rss: /* @__PURE__ */ __name(() => 0, "rss") });
  // --- undefined props ---
  mainModule = void 0;
  domain = void 0;
  // optional
  send = void 0;
  exitCode = void 0;
  channel = void 0;
  getegid = void 0;
  geteuid = void 0;
  getgid = void 0;
  getgroups = void 0;
  getuid = void 0;
  setegid = void 0;
  seteuid = void 0;
  setgid = void 0;
  setgroups = void 0;
  setuid = void 0;
  // internals
  _events = void 0;
  _eventsCount = void 0;
  _exiting = void 0;
  _maxListeners = void 0;
  _debugEnd = void 0;
  _debugProcess = void 0;
  _fatalException = void 0;
  _getActiveHandles = void 0;
  _getActiveRequests = void 0;
  _kill = void 0;
  _preload_modules = void 0;
  _rawDebug = void 0;
  _startProfilerIdleNotifier = void 0;
  _stopProfilerIdleNotifier = void 0;
  _tickCallback = void 0;
  _disconnect = void 0;
  _handleQueue = void 0;
  _pendingMessage = void 0;
  _channel = void 0;
  _send = void 0;
  _linkedBinding = void 0;
};

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/@cloudflare/unenv-preset/dist/runtime/node/process.mjs
var globalProcess = globalThis["process"];
var getBuiltinModule = globalProcess.getBuiltinModule;
var workerdProcess = getBuiltinModule("node:process");
var unenvProcess = new Process({
  env: globalProcess.env,
  hrtime,
  // `nextTick` is available from workerd process v1
  nextTick: workerdProcess.nextTick
});
var { exit, features, platform } = workerdProcess;
var {
  _channel,
  _debugEnd,
  _debugProcess,
  _disconnect,
  _events,
  _eventsCount,
  _exiting,
  _fatalException,
  _getActiveHandles,
  _getActiveRequests,
  _handleQueue,
  _kill,
  _linkedBinding,
  _maxListeners,
  _pendingMessage,
  _preload_modules,
  _rawDebug,
  _send,
  _startProfilerIdleNotifier,
  _stopProfilerIdleNotifier,
  _tickCallback,
  abort,
  addListener,
  allowedNodeEnvironmentFlags,
  arch,
  argv,
  argv0,
  assert: assert2,
  availableMemory,
  binding,
  channel,
  chdir,
  config,
  connected,
  constrainedMemory,
  cpuUsage,
  cwd,
  debugPort,
  disconnect,
  dlopen,
  domain,
  emit,
  emitWarning,
  env,
  eventNames,
  execArgv,
  execPath,
  exitCode,
  finalization,
  getActiveResourcesInfo,
  getegid,
  geteuid,
  getgid,
  getgroups,
  getMaxListeners,
  getuid,
  hasUncaughtExceptionCaptureCallback,
  hrtime: hrtime3,
  initgroups,
  kill,
  listenerCount,
  listeners,
  loadEnvFile,
  mainModule,
  memoryUsage,
  moduleLoadList,
  nextTick,
  off,
  on,
  once,
  openStdin,
  permission,
  pid,
  ppid,
  prependListener,
  prependOnceListener,
  rawListeners,
  reallyExit,
  ref,
  release,
  removeAllListeners,
  removeListener,
  report,
  resourceUsage,
  send,
  setegid,
  seteuid,
  setgid,
  setgroups,
  setMaxListeners,
  setSourceMapsEnabled,
  setuid,
  setUncaughtExceptionCaptureCallback,
  sourceMapsEnabled,
  stderr,
  stdin,
  stdout,
  throwDeprecation,
  title,
  traceDeprecation,
  umask,
  unref,
  uptime,
  version,
  versions
} = unenvProcess;
var _process = {
  abort,
  addListener,
  allowedNodeEnvironmentFlags,
  hasUncaughtExceptionCaptureCallback,
  setUncaughtExceptionCaptureCallback,
  loadEnvFile,
  sourceMapsEnabled,
  arch,
  argv,
  argv0,
  chdir,
  config,
  connected,
  constrainedMemory,
  availableMemory,
  cpuUsage,
  cwd,
  debugPort,
  dlopen,
  disconnect,
  emit,
  emitWarning,
  env,
  eventNames,
  execArgv,
  execPath,
  exit,
  finalization,
  features,
  getBuiltinModule,
  getActiveResourcesInfo,
  getMaxListeners,
  hrtime: hrtime3,
  kill,
  listeners,
  listenerCount,
  memoryUsage,
  nextTick,
  on,
  off,
  once,
  pid,
  platform,
  ppid,
  prependListener,
  prependOnceListener,
  rawListeners,
  release,
  removeAllListeners,
  removeListener,
  report,
  resourceUsage,
  setMaxListeners,
  setSourceMapsEnabled,
  stderr,
  stdin,
  stdout,
  title,
  throwDeprecation,
  traceDeprecation,
  umask,
  uptime,
  version,
  versions,
  // @ts-expect-error old API
  domain,
  initgroups,
  moduleLoadList,
  reallyExit,
  openStdin,
  assert: assert2,
  binding,
  send,
  exitCode,
  channel,
  getegid,
  geteuid,
  getgid,
  getgroups,
  getuid,
  setegid,
  seteuid,
  setgid,
  setgroups,
  setuid,
  permission,
  mainModule,
  _events,
  _eventsCount,
  _exiting,
  _maxListeners,
  _debugEnd,
  _debugProcess,
  _fatalException,
  _getActiveHandles,
  _getActiveRequests,
  _kill,
  _preload_modules,
  _rawDebug,
  _startProfilerIdleNotifier,
  _stopProfilerIdleNotifier,
  _tickCallback,
  _disconnect,
  _handleQueue,
  _pendingMessage,
  _channel,
  _send,
  _linkedBinding
};
var process_default = _process;

// ../../../../../private/var/folders/fj/z0v38s4n609d2ntgwm6ylyt800899t/T/nfl-wrangler-d9m3vG/node_modules/wrangler/_virtual_unenv_global_polyfill-@cloudflare-unenv-preset-node-process
globalThis.process = process_default;

// src/config/teamRegistry.js
var NFL_DIVISIONS = {
  // NFC
  SF: "NFC West",
  SEA: "NFC West",
  LAR: "NFC West",
  ARI: "NFC West",
  DET: "NFC North",
  MIN: "NFC North",
  GB: "NFC North",
  CHI: "NFC North",
  PHI: "NFC East",
  DAL: "NFC East",
  NYG: "NFC East",
  WAS: "NFC East",
  TB: "NFC South",
  NO: "NFC South",
  ATL: "NFC South",
  CAR: "NFC South",
  // AFC
  BUF: "AFC East",
  MIA: "AFC East",
  NE: "AFC East",
  NYJ: "AFC East",
  BAL: "AFC North",
  CIN: "AFC North",
  CLE: "AFC North",
  PIT: "AFC North",
  HOU: "AFC South",
  IND: "AFC South",
  JAX: "AFC South",
  TEN: "AFC South",
  DEN: "AFC West",
  KC: "AFC West",
  LV: "AFC West",
  LAC: "AFC West"
};
function hexToRgb(hex = "#000000") {
  const clean = String(hex || "").replace(/^#/, "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) return { r: 0, g: 0, b: 0 };
  const n = parseInt(full, 16);
  return { r: n >> 16 & 255, g: n >> 8 & 255, b: n & 255 };
}
__name(hexToRgb, "hexToRgb");
function hexToRgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
__name(hexToRgba, "hexToRgba");
function hexToRgbTriplet(hex) {
  const { r, g, b } = hexToRgb(hex);
  return `${r}, ${g}, ${b}`;
}
__name(hexToRgbTriplet, "hexToRgbTriplet");
function computeOnPrimaryInk(primaryHex, primaryBrightHex = "") {
  const whitePrimary = computeContrastRatio("#FFFFFF", primaryHex);
  const whiteBright = primaryBrightHex ? computeContrastRatio("#FFFFFF", primaryBrightHex) : whitePrimary;
  const darkPrimary = computeContrastRatio("#0B0D10", primaryHex);
  const darkBright = primaryBrightHex ? computeContrastRatio("#0B0D10", primaryBrightHex) : darkPrimary;
  const minWhite = Math.min(whitePrimary, whiteBright);
  const minDark = Math.min(darkPrimary, darkBright);
  return minWhite < 4.5 && minDark > minWhite ? "#0B0D10" : "#FFFFFF";
}
__name(computeOnPrimaryInk, "computeOnPrimaryInk");
var OURLADS_TEAM_CODE_OVERRIDES = {
  ARI: "ARZ",
  BAL: "BLT",
  CLE: "CLV",
  HOU: "HST"
};
var OFFICIAL_TEAM_X_HANDLES = Object.freeze({
  SF: "49ers",
  SEA: "Seahawks",
  LAR: "RamsNFL",
  ARI: "AZCardinals",
  MIN: "Vikings",
  DET: "Lions",
  GB: "packers",
  CHI: "ChicagoBears",
  PHI: "Eagles",
  DAL: "dallascowboys",
  NYG: "Giants",
  WAS: "Commanders",
  TB: "Buccaneers",
  NO: "Saints",
  ATL: "AtlantaFalcons",
  CAR: "Panthers",
  BUF: "BuffaloBills",
  NE: "Patriots",
  MIA: "MiamiDolphins",
  NYJ: "nyjets",
  BAL: "Ravens",
  CIN: "Bengals",
  CLE: "Browns",
  PIT: "steelers",
  HOU: "HoustonTexans",
  IND: "Colts",
  JAX: "Jaguars",
  TEN: "Titans",
  KC: "Chiefs",
  LAC: "chargers",
  DEN: "Broncos",
  LV: "Raiders"
});
var DEFAULT_TEAM_NICKNAME_ALIASES = {
  SF: ["49ers", "Niners"],
  SEA: ["Seahawks", "Hawks"],
  LAR: ["Rams"],
  ARI: ["Cardinals", "Cards"],
  DET: ["Lions"],
  MIN: ["Vikings", "Vikes"],
  GB: ["Packers", "Pack"],
  CHI: ["Bears"],
  PHI: ["Eagles", "Birds"],
  DAL: ["Cowboys", "Boys"],
  NYG: ["Giants", "G-Men"],
  WAS: ["Commanders"],
  TB: ["Buccaneers", "Bucs"],
  NO: ["Saints"],
  ATL: ["Falcons"],
  CAR: ["Panthers"],
  BUF: ["Bills", "Buffalo"],
  MIA: ["Dolphins", "Fins", "Phins"],
  NE: ["Patriots", "Pats"],
  NYJ: ["Jets"],
  BAL: ["Ravens"],
  CIN: ["Bengals"],
  CLE: ["Browns"],
  PIT: ["Steelers"],
  HOU: ["Texans"],
  IND: ["Colts"],
  JAX: ["Jaguars", "Jags"],
  TEN: ["Titans"],
  DEN: ["Broncos"],
  KC: ["Chiefs"],
  LV: ["Raiders"],
  LAC: ["Chargers", "Bolts"]
};
var AMBIGUOUS_GENERIC_CITY_TEAMS = /* @__PURE__ */ new Set(["NYG", "NYJ", "LAR", "LAC", "WAS", "CAR", "TEN", "ARI", "MIN"]);
function computeRelativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lin = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}
__name(computeRelativeLuminance, "computeRelativeLuminance");
function computeContrastRatio(hexA, hexB) {
  const l1 = computeRelativeLuminance(hexA);
  const l2 = computeRelativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}
__name(computeContrastRatio, "computeContrastRatio");
function buildThemeSpec({
  darkName,
  lightName,
  darkBg = "#0B0D10",
  darkElevated = "#13171E",
  darkCardAlt = "#181E27",
  darkPrimary,
  darkPrimaryBright,
  darkSecondary,
  darkSecondaryBright,
  lightBg = "#F6F7FA",
  lightCardAlt = "#ECEFF5",
  lightPrimary,
  lightPrimaryBright,
  lightSecondary,
  lightSecondaryBright,
  crestPrimary,
  crestSecondary,
  crestInk = "#FFFFFF"
}) {
  return {
    dark: {
      name: darkName,
      bgPrimary: darkBg,
      bgElevated: darkElevated,
      bgCardAlt: darkCardAlt,
      bgInput: "#0E1218",
      bgHeader: darkBg,
      bgGlass: hexToRgba(darkBg, 0.9),
      primary: darkPrimary,
      primaryBright: darkPrimaryBright,
      primarySoft: hexToRgba(darkPrimaryBright, 0.16),
      secondary: darkSecondary,
      secondaryBright: darkSecondaryBright,
      secondarySoft: hexToRgba(darkSecondary, 0.15),
      secondaryBorder: hexToRgba(darkSecondary, 0.34),
      glowPrimary: hexToRgba(darkPrimary, 0.17),
      glowSecondary: hexToRgba(darkSecondary, 0.06),
      themeColor: darkBg
    },
    light: {
      name: lightName,
      bgPrimary: lightBg,
      bgElevated: "#FFFFFF",
      bgCardAlt: lightCardAlt,
      bgInput: "#FFFFFF",
      bgHeader: lightBg,
      bgGlass: hexToRgba(lightBg, 0.92),
      primary: lightPrimary,
      primaryBright: lightPrimaryBright,
      primarySoft: hexToRgba(lightPrimary, 0.1),
      secondary: lightSecondary,
      secondaryBright: lightSecondaryBright,
      secondarySoft: hexToRgba(lightSecondary, 0.16),
      secondaryBorder: hexToRgba(lightSecondary, 0.36),
      glowPrimary: hexToRgba(lightSecondary, 0.13),
      glowSecondary: hexToRgba(lightPrimary, 0.05),
      themeColor: lightBg
    },
    crest: {
      primary: crestPrimary || lightPrimary,
      secondary: crestSecondary || darkSecondary,
      ink: crestInk
    }
  };
}
__name(buildThemeSpec, "buildThemeSpec");
function makeTeamEntry(raw) {
  const abbr = raw.abbr.toUpperCase();
  const slug = raw.slug.toLowerCase();
  const isSf = abbr === "SF";
  const division = NFL_DIVISIONS[abbr];
  const conference = division.startsWith("AFC") ? "AFC" : "NFC";
  const divisionRivals = Object.entries(NFL_DIVISIONS).filter(([k, div]) => div === division && k !== abbr).map(([k]) => k);
  const clubDomain = raw.clubDomain;
  const storageKeys = isSf ? {
    prefs: "joshal_49ers_hq_prefs_v1",
    recentSearches: "49ers_faithful_recent_searches_v1",
    weeklyPracticeLegacy: "joshal_49ers_weekly_practice_v1",
    weeklyPracticeLegacyV2: "joshal_49ers_weekly_practice_v2",
    weeklyPracticeLegacyV3: "joshal_49ers_weekly_practice_v3",
    weeklyPractice: "joshal_49ers_weekly_practice_v4",
    gamedayInactives: "joshal_49ers_gameday_inactives_v1",
    postGameInjuriesLegacy: "joshal_49ers_postgame_injuries_v1",
    postGameInjuries: "joshal_49ers_postgame_injuries_v2",
    podcastCache: "49ers-podcast-studio-audio-v1",
    podcastCachePrefix: "49ers-podcast-studio-audio-",
    podcastIdb: "49ers_podcast_audio_idb_v1",
    offlineIdb: "49ers_faithful_offline_v1",
    swCachePrefix: "49ers-faithful-"
  } : {
    prefs: `joshal_${slug}_hq_prefs_v1`,
    recentSearches: `${slug}_hq_recent_searches_v1`,
    weeklyPracticeLegacy: `joshal_${slug}_weekly_practice_v1`,
    weeklyPracticeLegacyV2: `joshal_${slug}_weekly_practice_v2`,
    weeklyPracticeLegacyV3: `joshal_${slug}_weekly_practice_v3`,
    weeklyPractice: `joshal_${slug}_weekly_practice_v4`,
    gamedayInactives: `joshal_${slug}_gameday_inactives_v1`,
    postGameInjuriesLegacy: `joshal_${slug}_postgame_injuries_v1`,
    postGameInjuries: `joshal_${slug}_postgame_injuries_v2`,
    podcastCache: `${slug}-podcast-studio-audio-v1`,
    podcastCachePrefix: `${slug}-podcast-studio-audio-`,
    podcastIdb: `${slug}_podcast_audio_idb_v1`,
    offlineIdb: `${slug}_hq_offline_v1`,
    swCachePrefix: `${slug}-hq-`
  };
  const assets = {
    crestSvg: `./assets/teams/${slug}/crest.svg?v=1`,
    appIconSvg: `./assets/teams/${slug}/app-icon.svg?v=1`,
    appleTouchIconPng: `./assets/teams/${slug}/apple-touch-icon.png?v=1`,
    appleTouchIcon180Png: `./assets/teams/${slug}/apple-touch-icon-180.png?v=1`
  };
  const brandName = raw.brandName || (isSf ? "49ers Faithful" : `${raw.nickname} HQ`);
  const shortTitle = raw.shortTitle || raw.nickname;
  return {
    abbr,
    slug,
    domain: `${slug}.joshal.com`,
    aliases: [.../* @__PURE__ */ new Set([slug, abbr.toLowerCase(), ...raw.aliases || []])],
    espnId: Number(raw.espnId),
    espnAbbr: (raw.espnAbbr || abbr).toLowerCase(),
    otcSlug: raw.otcSlug,
    cbsAbbr: (raw.cbsAbbr || abbr).toUpperCase(),
    cbsSlug: raw.cbsSlug || raw.otcSlug,
    pfrAbbr: (raw.pfrAbbr || abbr).toLowerCase(),
    rotowireSlug: raw.rotowireSlug || raw.otcSlug,
    nflTrackerSlug: raw.nflTrackerSlug || raw.otcSlug,
    city: raw.city,
    nickname: raw.nickname,
    fullName: `${raw.city} ${raw.nickname}`,
    stadium: raw.stadium,
    brandName,
    shortTitle,
    conference,
    division,
    divisionRivals,
    timezone: raw.timezone,
    officialXHandle: raw.officialXHandle || OFFICIAL_TEAM_X_HANDLES[abbr] || slug,
    clubDomain,
    clubRosterUrl: `https://www.${clubDomain}/team/players-roster/`,
    clubInjuryUrl: `https://www.${clubDomain}/team/injury-report/`,
    clubNewsUrl: `https://www.${clubDomain}/news/`,
    clubRssUrls: raw.clubRssUrls || [
      `https://www.${clubDomain}/rss/news`,
      `https://www.${clubDomain}/rss/videos`
    ],
    priorityTier: isSf ? "vip" : "standard",
    storageKeys,
    assets,
    themes: raw.themes,
    coachesSeed: raw.coachesSeed || null,
    ourladsCode: OURLADS_TEAM_CODE_OVERRIDES[abbr] || abbr,
    keywordRules: {
      requiredNicknames: raw.requiredNicknames || DEFAULT_TEAM_NICKNAME_ALIASES[abbr] || [raw.nickname],
      excludeGenericCity: raw.excludeGenericCity !== void 0 ? Boolean(raw.excludeGenericCity) : AMBIGUOUS_GENERIC_CITY_TEAMS.has(abbr),
      searchAliases: raw.searchAliases || [
        .../* @__PURE__ */ new Set([
          ...DEFAULT_TEAM_NICKNAME_ALIASES[abbr] || [raw.nickname],
          `${raw.city} ${raw.nickname}`
        ])
      ]
    },
    beatPodcastShows: raw.beatPodcastShows || [],
    youtubeFilmChannels: raw.youtubeFilmChannels || []
  };
}
__name(makeTeamEntry, "makeTeamEntry");
var ALL_NFL_TEAMS = [
  // ============================ NFC WEST ============================
  makeTeamEntry({
    abbr: "SF",
    slug: "49ers",
    aliases: ["niners", "sfo"],
    espnId: 25,
    espnAbbr: "sf",
    otcSlug: "san-francisco-49ers",
    cbsAbbr: "SF",
    pfrAbbr: "sfo",
    city: "San Francisco",
    nickname: "49ers",
    stadium: "Levi's Stadium",
    brandName: "49ers Faithful",
    shortTitle: "49ers",
    timezone: "America/Los_Angeles",
    clubDomain: "49ers.com",
    requiredNicknames: ["49ers", "Niners"],
    searchAliases: ["49ers", "Niners", "San Francisco 49ers"],
    coachesSeed: { hc: "Kyle Shanahan", oc: "Klay Kubiak", dc: "Raheem Morris", gm: "John Lynch" },
    themes: buildThemeSpec({
      darkName: "Levi's Night Game",
      lightName: "'94 Throwback",
      darkBg: "#0B0D10",
      darkElevated: "#13171E",
      darkCardAlt: "#181E27",
      darkPrimary: "#AA0000",
      darkPrimaryBright: "#D41919",
      darkSecondary: "#B3995D",
      darkSecondaryBright: "#E7D29B",
      lightBg: "#F7F5F0",
      lightCardAlt: "#F1EDE2",
      lightPrimary: "#AA0000",
      lightPrimaryBright: "#B80000",
      lightSecondary: "#8C7034",
      lightSecondaryBright: "#6B5320",
      crestPrimary: "#AA0000",
      crestSecondary: "#B3995D"
    }),
    beatPodcastShows: [
      {
        id: "the_gold_standard",
        collectionId: 1524313515,
        name: "The Gold Standard",
        fullTitle: "The Gold Standard: San Francisco 49ers Podcast Network",
        hosts: 'Rob "Stats" Guerrera & Levin Black',
        network: "Audacy / Bleav",
        feedUrl: "https://rss.amperwave.net/v2/feed/audacynetwork/927bb572b427ed0168d252cd464a874b",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/the-gold-standard-san-francisco-49ers-podcast-network/id1524313515"
      },
      {
        id: "49ers_talk",
        collectionId: 1153457233,
        name: "49ers Talk",
        fullTitle: "49ers Talk: A San Francisco 49ers Podcast",
        hosts: "Matt Maiocco & Jennifer Lee Chan",
        network: "NBC Sports Bay Area",
        feedUrl: "https://feeds.simplecast.com/SCmnvidR",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/49ers-talk-a-san-francisco-49ers-podcast/id1153457233"
      },
      {
        id: "49ers_plus_minus",
        collectionId: 1827546443,
        name: "49ers +/-",
        fullTitle: "49ers Plus Minus",
        hosts: "Tim Kawakami & Matt Barrows",
        network: "The San Francisco Standard / Audacy",
        feedUrl: "https://rss.amperwave.net/v2/feed/audacynetwork/49ers-plus-minus",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/49ers-plus-minus/id1827546443"
      },
      {
        id: "dieter_and_hutch",
        collectionId: 1530087532,
        name: "Dieter and Hutch",
        fullTitle: "Dieter and Hutch",
        hosts: "Dieter Kurtenbach & Jake Hutchinson",
        network: "Bay Area News Group / KNBR",
        feedUrl: "https://feeds.castos.com/85z8",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/dieter-and-hutch/id1530087532"
      },
      {
        id: "locked_on_49ers",
        collectionId: 1143358718,
        name: "Locked On 49ers",
        fullTitle: "Locked On 49ers - Daily Podcast On The San Francisco 49ers",
        hosts: "Brian Peacock & Eric Crocker",
        network: "Locked On Podcast Network",
        feedUrl: "https://rss.pdrl.fm/f9f75c/feeds.simplecast.com/P83yLSb_",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/locked-on-49ers-daily-podcast-on-the-san-francisco-49ers/id1143358718"
      },
      {
        id: "lombardi_lounge",
        collectionId: 1757355831,
        name: "Lombardi Lounge",
        fullTitle: "The David Lombardi Lounge",
        hosts: "David Lombardi",
        network: "The SF Standard / Lombardi",
        feedUrl: "https://feeds.megaphone.fm/NSM7362508743",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/the-david-lombardi-lounge/id1757355831"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "SEA",
    slug: "seahawks",
    aliases: ["hawks"],
    espnId: 26,
    espnAbbr: "sea",
    otcSlug: "seattle-seahawks",
    cbsAbbr: "SEA",
    pfrAbbr: "sea",
    city: "Seattle",
    nickname: "Seahawks",
    stadium: "Lumen Field",
    brandName: "Seahawks 12s",
    timezone: "America/Los_Angeles",
    clubDomain: "seahawks.com",
    themes: buildThemeSpec({
      darkName: "Lumen Night",
      lightName: "Royal Throwback",
      darkPrimary: "#2D6CDF",
      darkPrimaryBright: "#5C9BFF",
      darkSecondary: "#7AD934",
      darkSecondaryBright: "#A6F065",
      lightBg: "#F4F7FA",
      lightCardAlt: "#E9EEF5",
      lightPrimary: "#002244",
      lightPrimaryBright: "#0A3B6E",
      lightSecondary: "#2F6B12",
      lightSecondaryBright: "#21500B",
      crestPrimary: "#002244",
      crestSecondary: "#69BE28"
    }),
    coachesSeed: { hc: "Mike Macdonald", oc: "Brian Fleury", dc: "Aden Durde", gm: "John Schneider" },
    beatPodcastShows: [
      {
        "id": "seahawks_locked_on_seahawks",
        "collectionId": 1151621299,
        "name": "Locked On Seahawks",
        "fullTitle": "Locked On Seahawks - Daily Podcast On The Seattle Seahawks",
        "hosts": "Locked On Podcast Network, Corbin Smith, Rob Rang",
        "network": "Locked On Podcast Network, Corbin Smith, Rob Rang",
        "feedUrl": "https://rss.pdrl.fm/099859/feeds.simplecast.com/nxLgqRTF",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-seahawks-daily-podcast-on-the-seattle-seahawks/id1151621299?uo=4"
      },
      {
        "id": "seahawks_seattle_overload",
        "collectionId": 1479116026,
        "name": "Seattle Overload",
        "fullTitle": "Seattle Overload",
        "hosts": "Seattle Overload",
        "network": "Seattle Overload",
        "feedUrl": "https://www.spreaker.com/show/5141915/episodes/feed",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/seattle-overload/id1479116026?uo=4"
      },
      {
        "id": "seahawks_daily_seahawks_podcast",
        "collectionId": 1153170207,
        "name": "Daily Seahawks Podcast",
        "fullTitle": "Daily Seahawks Podcast: HB Mornings & Real Hawk Talk",
        "hosts": "Brian Nemhauser",
        "network": "Brian Nemhauser",
        "feedUrl": "https://feeds.simplecast.com/9EKSl0eW",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/daily-seahawks-podcast-hb-mornings-real-hawk-talk/id1153170207?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "LAR",
    slug: "rams",
    aliases: ["la-rams"],
    espnId: 14,
    espnAbbr: "lar",
    otcSlug: "los-angeles-rams",
    cbsAbbr: "LAR",
    pfrAbbr: "ram",
    city: "Los Angeles",
    nickname: "Rams",
    stadium: "SoFi Stadium",
    brandName: "Rams House",
    timezone: "America/Los_Angeles",
    clubDomain: "therams.com",
    excludeGenericCity: true,
    themes: buildThemeSpec({
      darkName: "SoFi Night",
      lightName: "Royal & Sol",
      darkPrimary: "#2563EB",
      darkPrimaryBright: "#60A5FA",
      darkSecondary: "#F5C400",
      darkSecondaryBright: "#FFE159",
      lightBg: "#F5F7FB",
      lightCardAlt: "#EAEFF8",
      lightPrimary: "#003594",
      lightPrimaryBright: "#0047C2",
      lightSecondary: "#8A6900",
      lightSecondaryBright: "#6B5000",
      crestPrimary: "#003594",
      crestSecondary: "#FFA300"
    }),
    coachesSeed: { hc: "Sean McVay", oc: "Nathan Scheelhaase", dc: "Chris Shula", gm: "Les Snead" },
    beatPodcastShows: [
      {
        "id": "rams_locked_on_rams",
        "collectionId": 1148968947,
        "name": "Locked On Rams",
        "fullTitle": "Locked On Rams - Daily Podcast On The Los Angeles Rams",
        "hosts": "Locked On Podcast Network, Doug McKain, Travis Rodgers",
        "network": "Locked On Podcast Network, Doug McKain, Travis Rodgers",
        "feedUrl": "https://rss.pdrl.fm/3fd73b/feeds.simplecast.com/a4Q6EDeU",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-rams-daily-podcast-on-the-los-angeles-rams/id1148968947?uo=4"
      },
      {
        "id": "rams_11_personnel",
        "collectionId": 1477535034,
        "name": "11 Personnel",
        "fullTitle": "11 Personnel: A show about the Los Angeles Rams",
        "hosts": "The Athletic",
        "network": "The Athletic",
        "feedUrl": "https://feeds.acast.com/public/shows/6838b33f5b56407fa4a8fd2e",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/11-personnel-a-show-about-the-los-angeles-rams/id1477535034?uo=4"
      },
      {
        "id": "rams_rams_revealed",
        "collectionId": 1445232369,
        "name": "Rams Revealed",
        "fullTitle": "Rams Revealed",
        "hosts": "Rams Revealed: A LA Rams Podcast",
        "network": "Rams Revealed: A LA Rams Podcast",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/103243cb-c6ba-4495-9778-aeac015c4e45/5440af2a-32e6-4f66-b05a-aeac015c4e53/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/rams-revealed/id1445232369?uo=4"
      },
      {
        "id": "rams_rams_brothers",
        "collectionId": 1446481503,
        "name": "Rams Brothers",
        "fullTitle": "Rams Brothers: The Pod, An LA Rams Podcast",
        "hosts": "Nick Vespe, Dene Vespe",
        "network": "Nick Vespe, Dene Vespe",
        "feedUrl": "https://feeds.simplecast.com/tsCGHzbj",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/rams-brothers-the-pod-an-la-rams-podcast/id1446481503?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "ARI",
    slug: "cardinals",
    aliases: ["cards"],
    espnId: 22,
    espnAbbr: "ari",
    otcSlug: "arizona-cardinals",
    cbsAbbr: "ARI",
    pfrAbbr: "crd",
    city: "Arizona",
    nickname: "Cardinals",
    stadium: "State Farm Stadium",
    brandName: "Cardinals Red Sea",
    timezone: "America/Phoenix",
    clubDomain: "azcardinals.com",
    themes: buildThemeSpec({
      darkName: "Desert Night",
      lightName: "Cardinal White",
      darkPrimary: "#B8254B",
      darkPrimaryBright: "#F05279",
      darkSecondary: "#F2B830",
      darkSecondaryBright: "#FFD66B",
      lightBg: "#F9F6F6",
      lightCardAlt: "#F2EAEA",
      lightPrimary: "#97233F",
      lightPrimaryBright: "#B02345",
      lightSecondary: "#8A6008",
      lightSecondaryBright: "#6C4A04",
      crestPrimary: "#97233F",
      crestSecondary: "#FFB612"
    }),
    coachesSeed: { hc: "Mike LaFleur", oc: "Nathaniel Hackett", dc: "Nick Rallis", gm: "Monti Ossenfort" },
    beatPodcastShows: [
      {
        "id": "cardinals_locked_on_cardinals",
        "collectionId": 1161791386,
        "name": "Locked On Cardinals",
        "fullTitle": "Locked On Cardinals - Daily Podcast On The Arizona Cardinals",
        "hosts": "Locked On Podcast Network, Alex Clancy",
        "network": "Locked On Podcast Network, Alex Clancy",
        "feedUrl": "https://rss.pdrl.fm/21b2e1/feeds.simplecast.com/SRxnlfNZ",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-cardinals-daily-podcast-on-the-arizona-cardinals/id1161791386?uo=4"
      },
      {
        "id": "cardinals_arizona_cardinals_podcasts",
        "collectionId": 333230043,
        "name": "Arizona Cardinals Podcasts",
        "fullTitle": "Arizona Cardinals Podcasts",
        "hosts": "Arizona Cardinals",
        "network": "Arizona Cardinals",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/484044ef-7968-4466-8867-aeac01359d01/ad6ea3ae-0e78-456a-979a-aeac01359d14/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/arizona-cardinals-podcasts/id333230043?uo=4"
      },
      {
        "id": "cardinals_phnx_arizona_cardinals_podcast",
        "collectionId": 1584495230,
        "name": "PHNX Arizona Cardinals Podcast",
        "fullTitle": "PHNX Arizona Cardinals Podcast",
        "hosts": "ALLCITY Network, PHNX Sports",
        "network": "ALLCITY Network, PHNX Sports",
        "feedUrl": "https://rss.pdrl.fm/76e100/feeds.simplecast.com/stOiuixb",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/phnx-arizona-cardinals-podcast/id1584495230?uo=4"
      },
      {
        "id": "cardinals_seein_red",
        "collectionId": 1896892518,
        "name": "SEEIN\u2019 RED",
        "fullTitle": "SEEIN\u2019 RED: Arizona Cardinals Talk from an NFL Vet & Lifelong Fan",
        "hosts": "Seein' RED Podcast",
        "network": "Seein' RED Podcast",
        "feedUrl": "https://anchor.fm/s/10e4a6028/podcast/rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/seein-red-arizona-cardinals-talk-from-an-nfl-vet/id1896892518?uo=4"
      }
    ]
  }),
  // ============================ NFC NORTH ============================
  makeTeamEntry({
    abbr: "DET",
    slug: "lions",
    aliases: ["detroit", "onepride"],
    espnId: 8,
    espnAbbr: "det",
    otcSlug: "detroit-lions",
    cbsAbbr: "DET",
    pfrAbbr: "det",
    city: "Detroit",
    nickname: "Lions",
    stadium: "Ford Field",
    brandName: "Lions One Pride",
    timezone: "America/Detroit",
    clubDomain: "detroitlions.com",
    requiredNicknames: ["Lions", "Detroit"],
    searchAliases: ["Lions", "Detroit Lions", "One Pride"],
    coachesSeed: { hc: "Dan Campbell", oc: "Drew Petzing", dc: "Kelvin Sheppard", gm: "Brad Holmes" },
    themes: buildThemeSpec({
      darkName: "Ford Field Night",
      lightName: "Throwback Silver",
      darkBg: "#0A0E14",
      darkElevated: "#121822",
      darkCardAlt: "#18212E",
      darkPrimary: "#0076B6",
      darkPrimaryBright: "#4BB3F4",
      darkSecondary: "#B0B7BC",
      darkSecondaryBright: "#DCE2E7",
      lightBg: "#F4F7FA",
      lightCardAlt: "#E8EEF5",
      lightPrimary: "#005A9C",
      lightPrimaryBright: "#006CB8",
      lightSecondary: "#4B5A68",
      lightSecondaryBright: "#36434F",
      crestPrimary: "#0076B6",
      crestSecondary: "#B0B7BC"
    }),
    beatPodcastShows: [
      {
        id: "locked_on_lions",
        collectionId: 1140514879,
        name: "Locked On Lions",
        fullTitle: "Locked On Lions - Daily Podcast On The Detroit Lions",
        hosts: "Matt Dery",
        network: "Locked On Podcast Network",
        feedUrl: "https://rss.pdrl.fm/a0cc13/feeds.simplecast.com/ASw0G4io",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/locked-on-lions-daily-podcast-on-the-detroit-lions/id1140514879"
      },
      {
        id: "pride_of_detroit",
        collectionId: 1040380210,
        name: "Pride of Detroit PODcast",
        fullTitle: "Pride of Detroit: for Detroit Lions fans",
        hosts: "Jeremy Reisman, Erik Schlitt & Ryan Mathews",
        network: "SB Nation / Vox Media",
        feedUrl: "https://feeds.megaphone.fm/pride-of-detroit-lions",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/pride-of-detroit-for-detroit-lions-fans/id1040380210"
      },
      {
        id: "detroit_lions_podcast",
        collectionId: 1003655963,
        name: "The Detroit Lions Podcast",
        fullTitle: "The Detroit Lions Podcast",
        hosts: "Chris Risdon & Jeff Risdon",
        network: "Detroit Lions Podcast",
        feedUrl: "https://feeds.megaphone.fm/TTEOS7469992862",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/the-detroit-lions-podcast/id1003655963"
      },
      {
        id: "dungeon_of_doom",
        collectionId: 1594683060,
        name: "Dungeon of Doom",
        fullTitle: "Dungeon of Doom: A Detroit Lions podcast from MLive",
        hosts: "Ben Raven & MLive Beat Staff",
        network: "MLive Media Group",
        feedUrl: "https://feeds.megaphone.fm/dungeonofdoom",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/dungeon-of-doom-a-detroit-lions-podcast-from-mlive/id1594683060"
      },
      {
        id: "one_pridecast",
        collectionId: 1387861240,
        name: "One Pridecast",
        fullTitle: "Detroit Lions | One Pridecast",
        hosts: "Tim Twentyman & Dannie Rogers",
        network: "Detroit Lions Official",
        feedUrl: "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/1db823d3-0609-49f2-a7a3-aeac0147ae98/d3f9c6bb-f33c-4f8f-9ded-aeac0147aea6/podcast.rss",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/detroit-lions-one-pridecast/id1387861240"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "MIN",
    slug: "vikings",
    aliases: ["vikes"],
    espnId: 16,
    espnAbbr: "min",
    otcSlug: "minnesota-vikings",
    cbsAbbr: "MIN",
    pfrAbbr: "min",
    city: "Minnesota",
    nickname: "Vikings",
    stadium: "U.S. Bank Stadium",
    brandName: "Vikings Skol",
    timezone: "America/Chicago",
    clubDomain: "vikings.com",
    themes: buildThemeSpec({
      darkName: "Valhalla Night",
      lightName: "Purple & Gold",
      darkPrimary: "#7C4DFF",
      darkPrimaryBright: "#A98BFF",
      darkSecondary: "#F5C400",
      darkSecondaryBright: "#FFE066",
      lightBg: "#F7F5FA",
      lightCardAlt: "#EEE9F5",
      lightPrimary: "#4F2683",
      lightPrimaryBright: "#61329E",
      lightSecondary: "#8A6700",
      lightSecondaryBright: "#6B4F00",
      crestPrimary: "#4F2683",
      crestSecondary: "#FFC62F"
    }),
    coachesSeed: { hc: "Kevin O'Connell", oc: "Wes Phillips", dc: "Brian Flores", gm: "Nolan Teasley" },
    beatPodcastShows: [
      {
        "id": "vikings_locked_on_vikings",
        "collectionId": 1144153403,
        "name": "Locked On Vikings",
        "fullTitle": "Locked On Vikings - Daily Podcast On The Minnesota Vikings",
        "hosts": "Locked On Podcast Network, Luke Braun",
        "network": "Locked On Podcast Network, Luke Braun",
        "feedUrl": "https://rss.pdrl.fm/dbd095/feeds.simplecast.com/sa0QprVo",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-vikings-daily-podcast-on-the-minnesota-vikings/id1144153403?uo=4"
      },
      {
        "id": "vikings_purple_insider",
        "collectionId": 1513529873,
        "name": "Purple Insider",
        "fullTitle": "Purple Insider - a Minnesota Vikings and NFL podcast",
        "hosts": "Matthew Coller, Bleav",
        "network": "Matthew Coller, Bleav",
        "feedUrl": "https://feeds.simplecast.com/PuzMMWua",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/purple-insider-a-minnesota-vikings-and-nfl-podcast/id1513529873?uo=4"
      },
      {
        "id": "vikings_purple_daily",
        "collectionId": 923544550,
        "name": "Purple Daily",
        "fullTitle": "Purple Daily | a Minnesota Vikings podcast",
        "hosts": "SKOR North",
        "network": "SKOR North",
        "feedUrl": "https://rss.art19.com/purple-daily",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/purple-daily-a-minnesota-vikings-podcast/id923544550?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "GB",
    slug: "packers",
    aliases: ["pack", "gnb"],
    espnId: 9,
    espnAbbr: "gb",
    otcSlug: "green-bay-packers",
    cbsAbbr: "GB",
    pfrAbbr: "gnb",
    city: "Green Bay",
    nickname: "Packers",
    stadium: "Lambeau Field",
    brandName: "Go Pack Go",
    timezone: "America/Chicago",
    clubDomain: "packers.com",
    themes: buildThemeSpec({
      darkName: "Lambeau Night",
      lightName: "Titletown Classic",
      darkPrimary: "#247A53",
      darkPrimaryBright: "#4ADE96",
      darkSecondary: "#F2B830",
      darkSecondaryBright: "#FFD76E",
      lightBg: "#F6F7F3",
      lightCardAlt: "#EBF0E6",
      lightPrimary: "#203731",
      lightPrimaryBright: "#2B4E45",
      lightSecondary: "#8A6300",
      lightSecondaryBright: "#6B4B00",
      crestPrimary: "#203731",
      crestSecondary: "#FFB612"
    }),
    coachesSeed: { hc: "Matt LaFleur", oc: "Adam Stenavich", dc: "Jonathan Gannon", gm: "Brian Gutekunst" },
    beatPodcastShows: [
      {
        "id": "packers_locked_on_packers",
        "collectionId": 1144508840,
        "name": "Locked On Packers",
        "fullTitle": "Locked On Packers - Daily Podcast On The Green Bay Packers",
        "hosts": "Peter Bukowski, Locked On Podcast Network",
        "network": "Peter Bukowski, Locked On Podcast Network",
        "feedUrl": "https://rss.pdrl.fm/5b095f/feeds.simplecast.com/FkBDUQLt",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-packers-daily-podcast-on-the-green-bay-packers/id1144508840?uo=4"
      },
      {
        "id": "packers_packers_unscripted",
        "collectionId": 1039516531,
        "name": "Packers Unscripted",
        "fullTitle": "Packers Unscripted",
        "hosts": "Green Bay Packers",
        "network": "Green Bay Packers",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/3862fdb6-c358-40eb-88b2-aea8004103a7/b8766a57-277c-4d7e-965e-aea8004103b9/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/packers-unscripted/id1039516531?uo=4"
      },
      {
        "id": "packers_pack",
        "collectionId": 1414100645,
        "name": "Pack-A-Day",
        "fullTitle": "Pack-A-Day: Your Daily Packers Podcast",
        "hosts": "Blue Wire, Andy Herman",
        "network": "Blue Wire, Andy Herman",
        "feedUrl": "https://feeds.simplecast.com/wX3kDX_W",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/pack-a-day-your-daily-packers-podcast/id1414100645?uo=4"
      },
      {
        "id": "packers_packernet_podcast",
        "collectionId": 1275596861,
        "name": "Packernet Podcast",
        "fullTitle": "Packernet Podcast: Daily Green Bay Packers Podcast",
        "hosts": "AC Sports",
        "network": "AC Sports",
        "feedUrl": "https://feeds.libsyn.com/545942/rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/packernet-podcast-daily-green-bay-packers-podcast/id1275596861?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "CHI",
    slug: "bears",
    aliases: ["da-bears"],
    espnId: 3,
    espnAbbr: "chi",
    otcSlug: "chicago-bears",
    cbsAbbr: "CHI",
    pfrAbbr: "chi",
    city: "Chicago",
    nickname: "Bears",
    stadium: "Soldier Field",
    brandName: "Da Bears",
    timezone: "America/Chicago",
    clubDomain: "chicagobears.com",
    themes: buildThemeSpec({
      darkName: "Soldier Field Night",
      lightName: "Midway Classic",
      darkPrimary: "#E35B2B",
      darkPrimaryBright: "#FF7B4D",
      darkSecondary: "#8BA6CC",
      darkSecondaryBright: "#B8CCE8",
      lightBg: "#F5F6F9",
      lightCardAlt: "#EAECEF",
      lightPrimary: "#0B162A",
      lightPrimaryBright: "#1B2E52",
      lightSecondary: "#B8360A",
      lightSecondaryBright: "#962B06",
      crestPrimary: "#0B162A",
      crestSecondary: "#C83803"
    }),
    coachesSeed: { hc: "Ben Johnson", oc: "Press Taylor", dc: "Dennis Allen", gm: "Ryan Poles" },
    beatPodcastShows: [
      {
        "id": "bears_locked_on_bears",
        "collectionId": 1141591437,
        "name": "Locked On Bears",
        "fullTitle": "Locked On Bears - Daily Podcast On The Chicago Bears",
        "hosts": "Locked On Podcast Network, Lorin Cox",
        "network": "Locked On Podcast Network, Lorin Cox",
        "feedUrl": "https://rss.pdrl.fm/16e145/feeds.simplecast.com/yvyasWU5",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-bears-daily-podcast-on-the-chicago-bears/id1141591437?uo=4"
      },
      {
        "id": "bears_chicago_bears_podcasts",
        "collectionId": 848457125,
        "name": "Chicago Bears Podcasts",
        "fullTitle": "Chicago Bears Podcasts",
        "hosts": "Chicago Bears",
        "network": "Chicago Bears",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/4f703a36-2fa9-4d42-b09a-aeac01327730/b3c8eeec-ff0b-46a5-b7e4-aeac0132773e/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/chicago-bears-podcasts/id848457125?uo=4"
      },
      {
        "id": "bears_chgo_chicago_bears_podcast",
        "collectionId": 1039910852,
        "name": "CHGO Chicago Bears Podcast",
        "fullTitle": "CHGO Chicago Bears Podcast",
        "hosts": "ALLCITY Network, CHGO Sports",
        "network": "ALLCITY Network, CHGO Sports",
        "feedUrl": "https://feeds.simplecast.com/oSbdDATR",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/chgo-chicago-bears-podcast/id1039910852?uo=4"
      },
      {
        "id": "bears_the_chicago_bears_podcast",
        "collectionId": 1683659497,
        "name": "The Chicago Bears Podcast",
        "fullTitle": "The Chicago Bears Podcast",
        "hosts": "ESPN Chicago",
        "network": "ESPN Chicago",
        "feedUrl": "https://rss.amperwave.net/v2/feed/good-karma/wmvp-am-the_chicago_bears_podcast/itunes_akrgV",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/the-chicago-bears-podcast/id1683659497?uo=4"
      }
    ]
  }),
  // ============================ NFC EAST ============================
  makeTeamEntry({
    abbr: "PHI",
    slug: "eagles",
    aliases: ["birds"],
    espnId: 21,
    espnAbbr: "phi",
    otcSlug: "philadelphia-eagles",
    cbsAbbr: "PHI",
    pfrAbbr: "phi",
    city: "Philadelphia",
    nickname: "Eagles",
    stadium: "Lincoln Financial Field",
    brandName: "Fly Eagles Fly",
    timezone: "America/New_York",
    clubDomain: "philadelphiaeagles.com",
    themes: buildThemeSpec({
      darkName: "Midnight Green",
      lightName: "Kelly Throwback",
      darkPrimary: "#13828E",
      darkPrimaryBright: "#36C2CF",
      darkSecondary: "#A5ACAF",
      darkSecondaryBright: "#D2D8DB",
      lightBg: "#F4F8F8",
      lightCardAlt: "#E7F0F0",
      lightPrimary: "#004C54",
      lightPrimaryBright: "#00646E",
      lightSecondary: "#4B575C",
      lightSecondaryBright: "#354045",
      crestPrimary: "#004C54",
      crestSecondary: "#A5ACAF"
    }),
    coachesSeed: { hc: "Nick Sirianni", oc: "Sean Mannion", dc: "Vic Fangio", gm: "Howie Roseman" },
    beatPodcastShows: [
      {
        "id": "eagles_locked_on_eagles",
        "collectionId": 1139903017,
        "name": "Locked On Eagles",
        "fullTitle": "Locked On Eagles - Daily Podcast On The Philadelphia Eagles",
        "hosts": "Locked On Podcast Network, Louie DiBiase, Gino Cammilleri",
        "network": "Locked On Podcast Network, Louie DiBiase, Gino Cammilleri",
        "feedUrl": "https://rss.pdrl.fm/32c77c/feeds.simplecast.com/yy6iqCPY",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-eagles-daily-podcast-on-the-philadelphia-eagles/id1139903017?uo=4"
      },
      {
        "id": "eagles_phly_philadelphia_eagles_podcast",
        "collectionId": 1706944557,
        "name": "PHLY Philadelphia Eagles Podcast",
        "fullTitle": "PHLY Philadelphia Eagles Podcast",
        "hosts": "ALLCITY Network, PHLY Sports",
        "network": "ALLCITY Network, PHLY Sports",
        "feedUrl": "https://feeds.simplecast.com/rR8B4DDE",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/phly-philadelphia-eagles-podcast/id1706944557?uo=4"
      },
      {
        "id": "eagles_eagle_eye",
        "collectionId": 1376641140,
        "name": "Eagle Eye",
        "fullTitle": "Eagle Eye: A Philadelphia Eagles Podcast",
        "hosts": "NBC Sports Philadelphia",
        "network": "NBC Sports Philadelphia",
        "feedUrl": "https://feeds.simplecast.com/_ENNUG3a",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/eagle-eye-a-philadelphia-eagles-podcast/id1376641140?uo=4"
      },
      {
        "id": "eagles_eagle_eye_in_the_sky_podcast",
        "collectionId": 1012041038,
        "name": "Eagle Eye In The Sky Podcast",
        "fullTitle": "Eagle Eye In The Sky Podcast",
        "hosts": "Philadelphia Eagles",
        "network": "Philadelphia Eagles",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/691b6a17-8656-4fee-9fbd-aeac01480e8b/5a091549-1020-4a08-beb5-aeac01480e9e/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/eagle-eye-in-the-sky-podcast/id1012041038?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "DAL",
    slug: "cowboys",
    aliases: ["boys"],
    espnId: 6,
    espnAbbr: "dal",
    otcSlug: "dallas-cowboys",
    cbsAbbr: "DAL",
    pfrAbbr: "dal",
    city: "Dallas",
    nickname: "Cowboys",
    stadium: "AT&T Stadium",
    brandName: "Cowboys Nation",
    timezone: "America/Chicago",
    clubDomain: "dallascowboys.com",
    themes: buildThemeSpec({
      darkName: "Starlight Navy",
      lightName: "Silver & Blue",
      darkPrimary: "#2965B5",
      darkPrimaryBright: "#64A2F0",
      darkSecondary: "#A4B0BE",
      darkSecondaryBright: "#CFD8E3",
      lightBg: "#F5F7FA",
      lightCardAlt: "#E9EEF5",
      lightPrimary: "#041E42",
      lightPrimaryBright: "#0B356E",
      lightSecondary: "#4E5B6B",
      lightSecondaryBright: "#374250",
      crestPrimary: "#041E42",
      crestSecondary: "#869397"
    }),
    coachesSeed: { hc: "Brian Schottenheimer", oc: "Klayton Adams", dc: "Christian Parker", gm: "Jerry Jones" },
    beatPodcastShows: [
      {
        "id": "cowboys_locked_on_cowboys",
        "collectionId": 1151519475,
        "name": "Locked On Cowboys",
        "fullTitle": "Locked On Cowboys - Daily Podcast On The Dallas Cowboys",
        "hosts": "Landon McCool, Marcus Mosher, Locked On Podcast Network",
        "network": "Landon McCool, Marcus Mosher, Locked On Podcast Network",
        "feedUrl": "https://rss.pdrl.fm/3e3416/feeds.simplecast.com/4NoEmSg7",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-cowboys-daily-podcast-on-the-dallas-cowboys/id1151519475?uo=4"
      },
      {
        "id": "cowboys_dallas_cowboys_podcasts",
        "collectionId": 1421978911,
        "name": "Dallas Cowboys Podcasts",
        "fullTitle": "Dallas Cowboys Podcasts",
        "hosts": "Dallas Cowboys",
        "network": "Dallas Cowboys",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/efde3178-5a7b-4797-90b2-aeac01489d98/8a52d4bf-df4a-40db-bfca-aeac01489da1/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/dallas-cowboys-podcasts/id1421978911?uo=4"
      },
      {
        "id": "cowboys_love_of_the_star",
        "collectionId": 1631178784,
        "name": "Love of the Star",
        "fullTitle": "Love of the Star: A Dallas Cowboys Podcast",
        "hosts": "Audacy",
        "network": "Audacy",
        "feedUrl": "https://rss.amperwave.net/v2/feed/audacynetwork/love-of-the-star",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/love-of-the-star-a-dallas-cowboys-podcast/id1631178784?uo=4"
      },
      {
        "id": "cowboys_talkin_cowboys",
        "collectionId": 213508091,
        "name": "Talkin' Cowboys",
        "fullTitle": "Talkin' Cowboys",
        "hosts": "Dallas Cowboys",
        "network": "Dallas Cowboys",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/daa09c7f-6c6b-44bd-b906-aeac01489de7/f8250829-ef85-42cf-90ff-aeac01489e03/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/talkin-cowboys/id213508091?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "NYG",
    slug: "giants",
    aliases: ["bigblue"],
    espnId: 19,
    espnAbbr: "nyg",
    otcSlug: "new-york-giants",
    cbsAbbr: "NYG",
    pfrAbbr: "nyg",
    city: "New York",
    nickname: "Giants",
    stadium: "MetLife Stadium",
    brandName: "Giants Big Blue",
    timezone: "America/New_York",
    clubDomain: "giants.com",
    excludeGenericCity: true,
    themes: buildThemeSpec({
      darkName: "Big Blue Night",
      lightName: "Meadowlands Classic",
      darkPrimary: "#2D66D4",
      darkPrimaryBright: "#689CFF",
      darkSecondary: "#E54B5D",
      darkSecondaryBright: "#FF7D8C",
      lightBg: "#F5F7FA",
      lightCardAlt: "#E9EEF5",
      lightPrimary: "#0B2265",
      lightPrimaryBright: "#15348F",
      lightSecondary: "#A71930",
      lightSecondaryBright: "#851023",
      crestPrimary: "#0B2265",
      crestSecondary: "#A71930"
    }),
    coachesSeed: { hc: "John Harbaugh", oc: "Matt Nagy", dc: "Dennard Wilson", gm: "Joe Schoen" },
    beatPodcastShows: [
      {
        "id": "giants_locked_on_giants",
        "collectionId": 1144941431,
        "name": "Locked On Giants",
        "fullTitle": "Locked On Giants - Daily Podcast On The New York Giants",
        "hosts": "Locked On Podcast Network",
        "network": "Locked On Podcast Network",
        "feedUrl": "https://rss.pdrl.fm/da64a7/feeds.simplecast.com/Iu3ZtP7n",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-giants-daily-podcast-on-the-new-york-giants/id1144941431?uo=4"
      },
      {
        "id": "giants_big_blue_banter",
        "collectionId": 1387339234,
        "name": "Big Blue Banter",
        "fullTitle": "Big Blue Banter: A New York Giants Football Podcast",
        "hosts": "Blue Wire",
        "network": "Blue Wire",
        "feedUrl": "https://feeds.simplecast.com/Zc7GfsBY",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/big-blue-banter-a-new-york-giants-football-podcast/id1387339234?uo=4"
      },
      {
        "id": "giants_big_blue_kickoff_live",
        "collectionId": 1486876072,
        "name": "Big Blue Kickoff Live",
        "fullTitle": "Big Blue Kickoff Live | New York Giants",
        "hosts": "New York Giants",
        "network": "New York Giants",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/39ec9424-442e-4f83-b8b1-aea900256654/e0103b25-98cc-437f-9cfc-aea90025666b/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/big-blue-kickoff-live-new-york-giants/id1486876072?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "WAS",
    slug: "commanders",
    aliases: ["wsh", "washington"],
    espnId: 28,
    espnAbbr: "wsh",
    otcSlug: "washington-commanders",
    cbsAbbr: "WAS",
    pfrAbbr: "was",
    city: "Washington",
    nickname: "Commanders",
    stadium: "Northwest Stadium",
    brandName: "Hail Washington",
    timezone: "America/New_York",
    clubDomain: "commanders.com",
    themes: buildThemeSpec({
      darkName: "Burgundy Night",
      lightName: "Capital Gold",
      darkPrimary: "#A83244",
      darkPrimaryBright: "#E56074",
      darkSecondary: "#F2B830",
      darkSecondaryBright: "#FFD66E",
      lightBg: "#F8F5F4",
      lightCardAlt: "#EFE8E6",
      lightPrimary: "#5A1414",
      lightPrimaryBright: "#7A1C1C",
      lightSecondary: "#8A6008",
      lightSecondaryBright: "#6B4804",
      crestPrimary: "#5A1414",
      crestSecondary: "#FFB612"
    }),
    coachesSeed: { hc: "Dan Quinn", oc: "David Blough", dc: "Daronte Jones", gm: "Adam Peters" },
    beatPodcastShows: [
      {
        "id": "commanders_locked_on_commanders",
        "collectionId": 1144183096,
        "name": "Locked On Commanders",
        "fullTitle": "Locked On Commanders - Daily Podcast On The Washington Commanders",
        "hosts": "Locked On Podcast Network, David Harrison",
        "network": "Locked On Podcast Network, David Harrison",
        "feedUrl": "https://rss.pdrl.fm/7c3048/feeds.simplecast.com/psq7p3Ar",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-commanders-daily-podcast-on-the-washington/id1144183096?uo=4"
      },
      {
        "id": "commanders_john_keim_report",
        "collectionId": 1455645619,
        "name": "John Keim Report",
        "fullTitle": "John Keim Report",
        "hosts": "Ampire Media, Bleav",
        "network": "Ampire Media, Bleav",
        "feedUrl": "https://feeds.simplecast.com/kSOAGvW5",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/john-keim-report/id1455645619?uo=4"
      },
      {
        "id": "commanders_the_al_galdi_podcast",
        "collectionId": 1553345193,
        "name": "The Al Galdi Podcast",
        "fullTitle": "The Al Galdi Podcast",
        "hosts": "Al Galdi, Blue Wire",
        "network": "Blue Wire",
        "feedUrl": "https://rss.pdrl.fm/411d5a/feeds.simplecast.com/Xn4Ik036",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/the-al-galdi-podcast/id1553345193?uo=4"
      },
      {
        "id": "commanders_beltway_football",
        "collectionId": 1151988852,
        "name": "Beltway Football",
        "fullTitle": "Beltway Football",
        "hosts": "JP Finlay, Mitch Tischler, Pete Hailey",
        "network": "Monumental Sports Network",
        "feedUrl": "https://rss.art19.com/beltway-football",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/beltway-football/id1151988852?uo=4"
      },
      {
        "id": "commanders_the_kevin_sheehan_show",
        "collectionId": 1435515037,
        "name": "The Kevin Sheehan Show",
        "fullTitle": "The Kevin Sheehan Show",
        "hosts": "Kevin Sheehan, Blue Wire",
        "network": "Kevin Sheehan, Blue Wire",
        "feedUrl": "https://feeds.simplecast.com/WN4LInTx",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/the-kevin-sheehan-show/id1435515037?uo=4"
      }
    ]
  }),
  // ============================ NFC SOUTH ============================
  makeTeamEntry({
    abbr: "TB",
    slug: "buccaneers",
    aliases: ["bucs", "tam"],
    espnId: 27,
    espnAbbr: "tb",
    otcSlug: "tampa-bay-buccaneers",
    cbsAbbr: "TB",
    pfrAbbr: "tam",
    city: "Tampa Bay",
    nickname: "Buccaneers",
    stadium: "Raymond James Stadium",
    brandName: "Bucs Krewe",
    timezone: "America/New_York",
    clubDomain: "buccaneers.com",
    themes: buildThemeSpec({
      darkName: "Pewter Night",
      lightName: "Creamsicle Heritage",
      darkPrimary: "#D51E34",
      darkPrimaryBright: "#FF5A6E",
      darkSecondary: "#B6A89D",
      darkSecondaryBright: "#DCD2C9",
      lightBg: "#F8F6F4",
      lightCardAlt: "#EFEAE6",
      lightPrimary: "#A50E22",
      lightPrimaryBright: "#C4162C",
      lightSecondary: "#5C514A",
      lightSecondaryBright: "#453C36",
      crestPrimary: "#D50A0A",
      crestSecondary: "#B1BABF"
    }),
    coachesSeed: { hc: "Todd Bowles", oc: "Zac Robinson", dc: "Todd Bowles", gm: "Jason Licht" },
    beatPodcastShows: [
      {
        "id": "buccaneers_locked_on_bucs",
        "collectionId": 1139752021,
        "name": "Locked On Bucs",
        "fullTitle": "Locked On Bucs \u2013 Daily Podcast On The Tampa Bay Buccaneers",
        "hosts": "Locked On Podcast Network, James Yarcho",
        "network": "Locked On Podcast Network, James Yarcho",
        "feedUrl": "https://rss.pdrl.fm/ca31e9/feeds.simplecast.com/mOWpQkH2",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-bucs-daily-podcast-on-the-tampa-bay-buccaneers/id1139752021?uo=4"
      },
      {
        "id": "buccaneers_salty_dogs",
        "collectionId": 1420665229,
        "name": "Salty Dogs",
        "fullTitle": "Salty Dogs",
        "hosts": "Tampa Bay Buccaneers",
        "network": "Tampa Bay Buccaneers",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/20267f26-3b4d-40d6-a5fd-aea90029f1eb/39bb7413-22e5-4a67-a26e-aea90029f1f9/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/salty-dogs/id1420665229?uo=4"
      },
      {
        "id": "buccaneers_pewter_report_podcast",
        "collectionId": 1216727537,
        "name": "Pewter Report Podcast",
        "fullTitle": "Pewter Report Podcast",
        "hosts": "Bucs",
        "network": "Bucs",
        "feedUrl": "https://feeds.megaphone.fm/RTERE6185627144",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/pewter-report-podcast/id1216727537?uo=4"
      },
      {
        "id": "buccaneers_bucs_players_table",
        "collectionId": 1436038723,
        "name": "Bucs Players' Table",
        "fullTitle": "Bucs Players' Table",
        "hosts": "Tampa Bay Buccaneers",
        "network": "Tampa Bay Buccaneers",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/47ba869d-38cf-4f27-ab21-aea90029f19b/a957d84b-925d-4e55-bb16-aea90029f1ae/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/bucs-players-table/id1436038723?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "NO",
    slug: "saints",
    aliases: ["nor", "whodat"],
    espnId: 18,
    espnAbbr: "no",
    otcSlug: "new-orleans-saints",
    cbsAbbr: "NO",
    pfrAbbr: "nor",
    city: "New Orleans",
    nickname: "Saints",
    stadium: "Caesars Superdome",
    brandName: "Saints Who Dat",
    timezone: "America/Chicago",
    clubDomain: "neworleanssaints.com",
    themes: buildThemeSpec({
      darkName: "Superdome Black",
      lightName: "Old Gold Classic",
      darkPrimary: "#C4A661",
      darkPrimaryBright: "#E6CA85",
      darkSecondary: "#B8BFC7",
      darkSecondaryBright: "#DCE2E8",
      lightBg: "#F7F5F0",
      lightCardAlt: "#EFECE3",
      lightPrimary: "#1A1A1A",
      lightPrimaryBright: "#333333",
      lightSecondary: "#806526",
      lightSecondaryBright: "#634D1A",
      crestPrimary: "#101820",
      crestSecondary: "#D3BC8D"
    }),
    coachesSeed: { hc: "Kellen Moore", oc: "Doug Nussmeier", dc: "Brandon Staley", gm: "Mickey Loomis" },
    beatPodcastShows: [
      {
        "id": "saints_locked_on_saints",
        "collectionId": 997872651,
        "name": "Locked On Saints",
        "fullTitle": "Locked On Saints - Daily Podcast On The New Orleans Saints",
        "hosts": "Locked On Podcast Network, Ross Jackson",
        "network": "Locked On Podcast Network, Ross Jackson",
        "feedUrl": "https://rss.pdrl.fm/83ac39/feeds.simplecast.com/aKgoC4uX",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-saints-daily-podcast-on-the-new-orleans-saints/id997872651?uo=4"
      },
      {
        "id": "saints_neworleans_football",
        "collectionId": 1153789570,
        "name": "NewOrleans.Football",
        "fullTitle": "NewOrleans.Football: Saints Podcast",
        "hosts": "NewOrleans.Football",
        "network": "NewOrleans.Football",
        "feedUrl": "https://feeds.transistor.fm/neworleans-football-saints-podcast",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/neworleans-football-saints-podcast/id1153789570?uo=4"
      },
      {
        "id": "saints_saints_happy_hour",
        "collectionId": 1023150373,
        "name": "Saints Happy Hour",
        "fullTitle": "Saints Happy Hour",
        "hosts": "Saints Happy Hour",
        "network": "Saints Happy Hour",
        "feedUrl": "https://rss.art19.com/saints-happy-hour",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/saints-happy-hour/id1023150373?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "ATL",
    slug: "falcons",
    aliases: ["dirtybirds"],
    espnId: 1,
    espnAbbr: "atl",
    otcSlug: "atlanta-falcons",
    cbsAbbr: "ATL",
    pfrAbbr: "atl",
    city: "Atlanta",
    nickname: "Falcons",
    stadium: "Mercedes-Benz Stadium",
    brandName: "Falcons Rise Up",
    timezone: "America/New_York",
    clubDomain: "atlantafalcons.com",
    themes: buildThemeSpec({
      darkName: "Benz Blackout",
      lightName: "Atlanta Classic",
      darkPrimary: "#C8233E",
      darkPrimaryBright: "#F55670",
      darkSecondary: "#A5ACAF",
      darkSecondaryBright: "#D2D8DB",
      lightBg: "#F7F6F6",
      lightCardAlt: "#EFECEC",
      lightPrimary: "#A71930",
      lightPrimaryBright: "#C21F39",
      lightSecondary: "#4E5559",
      lightSecondaryBright: "#383E42",
      crestPrimary: "#A71930",
      crestSecondary: "#A5ACAF"
    }),
    coachesSeed: { hc: "Kevin Stefanski", oc: "Tommy Rees", dc: "Jeff Ulbrich", gm: "Ian Cunningham" },
    beatPodcastShows: [
      {
        "id": "falcons_locked_on_falcons",
        "collectionId": 1147245791,
        "name": "Locked On Falcons",
        "fullTitle": "Locked On Falcons - Daily Podcast On The Atlanta Falcons",
        "hosts": "Locked On Podcast Network, Aaron Freeman",
        "network": "Locked On Podcast Network, Aaron Freeman",
        "feedUrl": "https://rss.pdrl.fm/d31f4c/feeds.simplecast.com/l96cnojt",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-falcons-daily-podcast-on-the-atlanta-falcons/id1147245791?uo=4"
      },
      {
        "id": "falcons_bleav_in_falcons",
        "collectionId": 1563021906,
        "name": "Bleav in Falcons",
        "fullTitle": "Bleav in Falcons",
        "hosts": "Bleav Network",
        "network": "Bleav",
        "feedUrl": "https://feeds.simplecast.com/GVQXOdsn",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/bleav-in-falcons/id1563021906?uo=4"
      },
      {
        "id": "falcons_outta_your_falcon_mind",
        "collectionId": 1590954165,
        "name": "Outta Your Falcon Mind",
        "fullTitle": "Outta Your Falcon Mind",
        "hosts": "Outta Your Falcon Mind",
        "network": "Outta Your Falcon Mind",
        "feedUrl": "https://anchor.fm/s/6b524804/podcast/rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/outta-your-falcon-mind/id1590954165?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "CAR",
    slug: "panthers",
    aliases: ["keeppounding"],
    espnId: 29,
    espnAbbr: "car",
    otcSlug: "carolina-panthers",
    cbsAbbr: "CAR",
    pfrAbbr: "car",
    city: "Carolina",
    nickname: "Panthers",
    stadium: "Bank of America Stadium",
    brandName: "Keep Pounding",
    timezone: "America/New_York",
    clubDomain: "panthers.com",
    themes: buildThemeSpec({
      darkName: "Black & Blue Night",
      lightName: "Process Blue",
      darkPrimary: "#0085CA",
      darkPrimaryBright: "#47B8F5",
      darkSecondary: "#BFC0BF",
      darkSecondaryBright: "#E0E2E2",
      lightBg: "#F4F8FB",
      lightCardAlt: "#E8F0F6",
      lightPrimary: "#005F91",
      lightPrimaryBright: "#0072AD",
      lightSecondary: "#4B555E",
      lightSecondaryBright: "#363E45",
      crestPrimary: "#0085CA",
      crestSecondary: "#BFC0BF"
    }),
    coachesSeed: { hc: "Dave Canales", oc: "Brad Idzik", dc: "Todd Wash", gm: "Dan Morgan" },
    beatPodcastShows: [
      {
        "id": "panthers_locked_on_panthers",
        "collectionId": 1150966073,
        "name": "Locked On Panthers",
        "fullTitle": "Locked On Panthers - Daily Podcast On The Carolina Panthers",
        "hosts": "Locked On Podcast Network, Julian Council",
        "network": "Locked On Podcast Network, Julian Council",
        "feedUrl": "https://rss.pdrl.fm/c2438b/feeds.simplecast.com/3JTeh8Y2",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-panthers-daily-podcast-on-the-carolina-panthers/id1150966073?uo=4"
      },
      {
        "id": "panthers_panthers_playbook",
        "collectionId": 1697162650,
        "name": "Panthers Playbook",
        "fullTitle": "Panthers Playbook",
        "hosts": "99.9 The Fan | Raleigh, North Carolina",
        "network": "99.9 The Fan | Raleigh, North Carolina",
        "feedUrl": "https://feed.cdnstream1.com/zjb/feed/download/99/c9/e8/99c9e89a-3322-4455-8c08-b882e03ba2af.xml",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/panthers-playbook/id1697162650?uo=4"
      },
      {
        "id": "panthers_bleav_in_carolina_panthers",
        "collectionId": 1515076603,
        "name": "Bleav in Panthers",
        "fullTitle": "Bleav in Carolina Panthers",
        "hosts": "Bleav Network",
        "network": "Bleav",
        "feedUrl": "https://feeds.simplecast.com/heiTBv_K",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/bleav-in-carolina-panthers/id1515076603?uo=4"
      }
    ]
  }),
  // ============================ AFC EAST ============================
  makeTeamEntry({
    abbr: "BUF",
    slug: "bills",
    aliases: ["buffalo", "billsmafia"],
    espnId: 2,
    espnAbbr: "buf",
    otcSlug: "buffalo-bills",
    cbsAbbr: "BUF",
    pfrAbbr: "buf",
    city: "Buffalo",
    nickname: "Bills",
    stadium: "Highmark Stadium",
    brandName: "Bills Mafia",
    timezone: "America/New_York",
    clubDomain: "buffalobills.com",
    requiredNicknames: ["Bills", "Buffalo"],
    searchAliases: ["Bills", "Buffalo Bills", "Bills Mafia"],
    coachesSeed: { hc: "Joe Brady", oc: "Pete Carmichael Jr.", dc: "Jim Leonhard", gm: "Brandon Beane" },
    themes: buildThemeSpec({
      darkName: "Highmark Night",
      lightName: "Standing Buffalo",
      darkBg: "#090D16",
      darkElevated: "#111827",
      darkCardAlt: "#172033",
      darkPrimary: "#1D5FD6",
      darkPrimaryBright: "#5E9AFF",
      darkSecondary: "#E5485B",
      darkSecondaryBright: "#FF7A8A",
      lightBg: "#F5F7FB",
      lightCardAlt: "#E8EEF8",
      lightPrimary: "#00338D",
      lightPrimaryBright: "#0047C2",
      lightSecondary: "#B80B2C",
      lightSecondaryBright: "#960722",
      crestPrimary: "#00338D",
      crestSecondary: "#C60C30"
    }),
    beatPodcastShows: [
      {
        id: "locked_on_bills",
        collectionId: 1145479962,
        name: "Locked On Bills",
        fullTitle: "Locked On Bills - Daily Podcast On The Buffalo Bills",
        hosts: "Joe Marino",
        network: "Locked On Podcast Network",
        feedUrl: "https://rss.pdrl.fm/8c06ff/feeds.simplecast.com/LIaoLB9Y",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/locked-on-bills-daily-podcast-on-the-buffalo-bills/id1145479962"
      },
      {
        id: "cover_1_buffalo",
        collectionId: 1370118411,
        name: "Cover 1 Buffalo",
        fullTitle: "Cover 1 Buffalo",
        hosts: "Greg Tompsett & Aaron Quinn",
        network: "Cover 1 Sports",
        feedUrl: "https://www.spreaker.com/show/2885244/episodes/feed",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/cover-1-buffalo/id1370118411"
      },
      {
        id: "buffalo_rumblings",
        collectionId: 1260431411,
        name: "Buffalo Rumblings",
        fullTitle: "Buffalo Rumblings: for Buffalo Bills fans",
        hosts: "Buffalo Rumblings Network",
        network: "SB Nation / Vox Media",
        feedUrl: "https://feeds.megaphone.fm/buffalo-rumblings-bills",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/buffalo-rumblings-for-buffalo-bills-fans/id1260431411"
      },
      {
        id: "shout_bills_podcast",
        collectionId: 1507446314,
        name: "Shout! Bills Podcast",
        fullTitle: "Shout! A football podcast on the Buffalo Bills with Matt Parrino and Ryan Talbot",
        hosts: "Matt Parrino & Ryan Talbot",
        network: "Syracuse.com / NYup.com",
        feedUrl: "https://feeds.megaphone.fm/shoutabuffalobillspodcast",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/shout-a-football-podcast-on-the-buffalo-bills-with/id1507446314"
      },
      {
        id: "buffalo_plus",
        collectionId: 1516732193,
        name: "Buffalo Plus",
        fullTitle: "Buffalo Plus: A Buffalo Bills podcast",
        hosts: "Mike Catalana, Jenna Cottrell & Dan Fetes",
        network: "Buffalo Plus",
        feedUrl: "https://feeds.megaphone.fm/SINCL4140657051",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/buffalo-plus-a-buffalo-bills-podcast/id1516732193"
      },
      {
        id: "one_bills_live",
        collectionId: 1649776359,
        name: "One Bills Live",
        fullTitle: "One Bills Live",
        hosts: "Chris Brown & Steve Tasker",
        network: "Buffalo Bills Official",
        feedUrl: "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/81b68f85-0c3c-4cd7-a504-aeac01336f91/6f9db0fa-bb9c-4c3f-b0df-aeac01336f9a/podcast.rss",
        appleShowUrl: "https://podcasts.apple.com/us/podcast/one-bills-live/id1649776359"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "NE",
    slug: "patriots",
    aliases: ["pats", "nwe"],
    espnId: 17,
    espnAbbr: "ne",
    otcSlug: "new-england-patriots",
    cbsAbbr: "NE",
    pfrAbbr: "nwe",
    city: "New England",
    nickname: "Patriots",
    stadium: "Gillette Stadium",
    brandName: "Pats Nation",
    timezone: "America/New_York",
    clubDomain: "patriots.com",
    themes: buildThemeSpec({
      darkName: "Foxborough Night",
      lightName: "Pat Patriot Classic",
      darkPrimary: "#2A63C9",
      darkPrimaryBright: "#689CFF",
      darkSecondary: "#E5485B",
      darkSecondaryBright: "#FF7D8C",
      lightBg: "#F5F7FA",
      lightCardAlt: "#E9EEF5",
      lightPrimary: "#002244",
      lightPrimaryBright: "#0D3866",
      lightSecondary: "#B30B2C",
      lightSecondaryBright: "#8F0722",
      crestPrimary: "#002244",
      crestSecondary: "#C60C30"
    }),
    coachesSeed: { hc: "Mike Vrabel", oc: "Josh McDaniels", dc: "Zak Kuhr", gm: "Eliot Wolf" },
    beatPodcastShows: [
      {
        "id": "patriots_locked_on_patriots",
        "collectionId": 1140512627,
        "name": "Locked On Patriots",
        "fullTitle": "Locked On Patriots - Daily Podcast On The New England Patriots",
        "hosts": "Locked On Podcast Network, Mike D\u2019Abate",
        "network": "Locked On Podcast Network, Mike D\u2019Abate",
        "feedUrl": "https://rss.pdrl.fm/b4173b/feeds.simplecast.com/wbru9pmV",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-patriots-daily-podcast-on-the-new-england/id1140512627?uo=4"
      },
      {
        "id": "patriots_patriots_unfiltered",
        "collectionId": 187310910,
        "name": "Patriots Unfiltered",
        "fullTitle": "Patriots Unfiltered",
        "hosts": "New England Patriots",
        "network": "New England Patriots",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/73e7109b-287b-452a-a1ac-aea9013f8eb9/fe972ea1-2d5b-44c5-ba0c-aea9013f8ec7/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/patriots-unfiltered/id187310910?uo=4"
      },
      {
        "id": "patriots_patriots_catch",
        "collectionId": 1648381074,
        "name": "Patriots Catch-22",
        "fullTitle": "Patriots Catch-22",
        "hosts": "New England Patriots",
        "network": "New England Patriots",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/fe294560-4c66-449e-9a9d-af200122c7cd/c0ed4fea-6fcc-49d3-a960-af2001232f20/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/patriots-catch-22/id1648381074?uo=4"
      },
      {
        "id": "patriots_patriots_postgame_show",
        "collectionId": 1120749709,
        "name": "Patriots Postgame Show",
        "fullTitle": "Patriots Postgame Show",
        "hosts": "New England Patriots",
        "network": "New England Patriots",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/39c85756-0a7b-45d3-b6dc-aea9013a26b8/db4bbad7-5435-46a4-844c-aea9013a26c1/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/patriots-postgame-show/id1120749709?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "MIA",
    slug: "dolphins",
    aliases: ["fins"],
    espnId: 15,
    espnAbbr: "mia",
    otcSlug: "miami-dolphins",
    cbsAbbr: "MIA",
    pfrAbbr: "mia",
    city: "Miami",
    nickname: "Dolphins",
    stadium: "Hard Rock Stadium",
    brandName: "Fins Up",
    timezone: "America/New_York",
    clubDomain: "miamidolphins.com",
    themes: buildThemeSpec({
      darkName: "Biscayne Night",
      lightName: "Aqua Throwback",
      darkPrimary: "#0099A8",
      darkPrimaryBright: "#3CD3E2",
      darkSecondary: "#FF7D45",
      darkSecondaryBright: "#FFA075",
      lightBg: "#F3F9FA",
      lightCardAlt: "#E5F2F4",
      lightPrimary: "#006875",
      lightPrimaryBright: "#007E8E",
      lightSecondary: "#B83C12",
      lightSecondaryBright: "#962E0B",
      crestPrimary: "#008E97",
      crestSecondary: "#FC4C02"
    }),
    coachesSeed: { hc: "Jeff Hafley", oc: "Bobby Slowik", dc: "Sean Duggan", gm: "Jon-Eric Sullivan" },
    beatPodcastShows: [
      {
        "id": "dolphins_locked_on_dolphins",
        "collectionId": 1137170219,
        "name": "Locked On Dolphins",
        "fullTitle": "Locked On Dolphins - Daily Podcast On The Miami Dolphins",
        "hosts": "Kyle Crabbs, Locked On Podcast Network",
        "network": "Kyle Crabbs, Locked On Podcast Network",
        "feedUrl": "https://rss.pdrl.fm/781205/feeds.simplecast.com/f8EFrtWR",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-dolphins-daily-podcast-on-the-miami-dolphins/id1137170219?uo=4"
      },
      {
        "id": "dolphins_drive_time_with_travis_wingfield",
        "collectionId": 1500281964,
        "name": "Drive Time with Travis Wingfield",
        "fullTitle": "Drive Time with Travis Wingfield",
        "hosts": "Miami Dolphins",
        "network": "Miami Dolphins",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/4ed207d2-7db7-4799-9aa5-aea90021be63/66d7bdfb-e635-4f56-bf92-aea90021be6c/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/drive-time-with-travis-wingfield/id1500281964?uo=4"
      },
      {
        "id": "dolphins_3_yards_per_carry",
        "collectionId": 1363764781,
        "name": "3 Yards Per Carry",
        "fullTitle": "3 Yards Per Carry - Miami Dolphins",
        "hosts": "Five Reasons Sports Network",
        "network": "Five Reasons Sports Network",
        "feedUrl": "https://feeds.redcircle.com/94143856-5d8a-44d5-8fd4-430ec1776120",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/3-yards-per-carry-miami-dolphins/id1363764781?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "NYJ",
    slug: "jets",
    aliases: ["ganggreen"],
    espnId: 20,
    espnAbbr: "nyj",
    otcSlug: "new-york-jets",
    cbsAbbr: "NYJ",
    pfrAbbr: "nyj",
    city: "New York",
    nickname: "Jets",
    stadium: "MetLife Stadium",
    brandName: "Jets Gang Green",
    timezone: "America/New_York",
    clubDomain: "newyorkjets.com",
    excludeGenericCity: true,
    themes: buildThemeSpec({
      darkName: "Stealth Black",
      lightName: "Gotham Green",
      darkPrimary: "#198754",
      darkPrimaryBright: "#47D18E",
      darkSecondary: "#A8B3BE",
      darkSecondaryBright: "#D4DCE3",
      lightBg: "#F4F8F6",
      lightCardAlt: "#E8F0EC",
      lightPrimary: "#125740",
      lightPrimaryBright: "#187053",
      lightSecondary: "#4A5752",
      lightSecondaryBright: "#34403B",
      crestPrimary: "#125740",
      crestSecondary: "#FFFFFF"
    }),
    coachesSeed: { hc: "Aaron Glenn", oc: "Frank Reich", dc: "Brian Duker", gm: "Darren Mougey" },
    beatPodcastShows: [
      {
        "id": "jets_locked_on_jets",
        "collectionId": 1149033319,
        "name": "Locked On Jets",
        "fullTitle": "Locked On Jets - Daily Podcast On The New York Jets",
        "hosts": "Locked On Podcast Network, John Butchko",
        "network": "Locked On Podcast Network, John Butchko",
        "feedUrl": "https://rss.pdrl.fm/118578/feeds.simplecast.com/x5WGS9vX",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-jets-daily-podcast-on-the-new-york-jets/id1149033319?uo=4"
      },
      {
        "id": "jets_play_like_a_jet",
        "collectionId": 1236901698,
        "name": "Play Like A Jet",
        "fullTitle": "Play Like A Jet: New York Jets",
        "hosts": "Play Like a Jet",
        "network": "Play Like a Jet",
        "feedUrl": "https://feeds.megaphone.fm/otjetspod",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/play-like-a-jet-new-york-jets/id1236901698?uo=4"
      },
      {
        "id": "jets_turn_on_the_jets",
        "collectionId": 1035386921,
        "name": "Turn On The Jets",
        "fullTitle": "Turn On The Jets: New York Jets",
        "hosts": "Turn on the Jets",
        "network": "Turn on the Jets",
        "feedUrl": "https://feeds.megaphone.fm/otjets",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/turn-on-the-jets-new-york-jets/id1035386921?uo=4"
      },
      {
        "id": "jets_oklahoma_drill",
        "collectionId": 1561404614,
        "name": "Oklahoma Drill",
        "fullTitle": "Oklahoma Drill | New York Jets & NFL Debates",
        "hosts": "Jets X-Factor",
        "network": "Jets X-Factor",
        "feedUrl": "https://rss.amperwave.net/v2/feed/audacynetwork/3837eb977658089e83bd96856c14287a",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/oklahoma-drill-new-york-jets-nfl-debates/id1561404614?uo=4"
      }
    ]
  }),
  // ============================ AFC NORTH ============================
  makeTeamEntry({
    abbr: "BAL",
    slug: "ravens",
    aliases: ["flock"],
    espnId: 33,
    espnAbbr: "bal",
    otcSlug: "baltimore-ravens",
    cbsAbbr: "BAL",
    pfrAbbr: "rav",
    city: "Baltimore",
    nickname: "Ravens",
    stadium: "M&T Bank Stadium",
    brandName: "Ravens Flock",
    timezone: "America/New_York",
    clubDomain: "baltimoreravens.com",
    themes: buildThemeSpec({
      darkName: "Charm City Night",
      lightName: "Purple & Gold",
      darkPrimary: "#7657E5",
      darkPrimaryBright: "#A38BFF",
      darkSecondary: "#E6B84C",
      darkSecondaryBright: "#F7D57E",
      lightBg: "#F6F5FA",
      lightCardAlt: "#ECE9F5",
      lightPrimary: "#241773",
      lightPrimaryBright: "#3825A3",
      lightSecondary: "#856216",
      lightSecondaryBright: "#664A0E",
      crestPrimary: "#241773",
      crestSecondary: "#9E7C0C"
    }),
    coachesSeed: { hc: "Jesse Minter", oc: "Declan Doyle", dc: "Anthony Weaver", gm: "Eric DeCosta" },
    beatPodcastShows: [
      {
        "id": "ravens_locked_on_ravens",
        "collectionId": 1153456714,
        "name": "Locked On Ravens",
        "fullTitle": "Locked On Ravens - Daily Podcast On The Baltimore Ravens",
        "hosts": "Locked On Podcast Network, Kevin Oestreicher",
        "network": "Locked On Podcast Network, Kevin Oestreicher",
        "feedUrl": "https://rss.pdrl.fm/e33f24/feeds.simplecast.com/CxbuJ6nL",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-ravens-daily-podcast-on-the-baltimore-ravens/id1153456714?uo=4"
      },
      {
        "id": "ravens_the_ravens_lounge",
        "collectionId": 1142013759,
        "name": "The Ravens Lounge",
        "fullTitle": "The Ravens Lounge",
        "hosts": "Baltimore Ravens",
        "network": "Baltimore Ravens",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/ab04e7fc-0340-470c-8ca2-aea70183e095/636a6b83-f979-4aeb-9f44-aea70183e0a3/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/the-ravens-lounge/id1142013759?uo=4"
      },
      {
        "id": "ravens_the_vault",
        "collectionId": 1635836036,
        "name": "The Vault",
        "fullTitle": "The Vault: A Podcast Covering the Baltimore Ravens",
        "hosts": "Bleav",
        "network": "Bleav",
        "feedUrl": "https://rss.pdrl.fm/0d589c/feeds.simplecast.com/FLv6o1WR",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/the-vault-a-podcast-covering-the-baltimore-ravens/id1635836036?uo=4"
      },
      {
        "id": "ravens_exit_52_podcast",
        "collectionId": 1874345406,
        "name": "Exit 52 Podcast",
        "fullTitle": "Exit 52 Podcast",
        "hosts": "Exit 52",
        "network": "Exit 52",
        "feedUrl": "https://feeds.soundcloud.com/users/soundcloud:users:1664629343/sounds.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/exit-52-podcast/id1874345406?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "CIN",
    slug: "bengals",
    aliases: ["whodey"],
    espnId: 4,
    espnAbbr: "cin",
    otcSlug: "cincinnati-bengals",
    cbsAbbr: "CIN",
    pfrAbbr: "cin",
    city: "Cincinnati",
    nickname: "Bengals",
    stadium: "Paycor Stadium",
    brandName: "Bengals Who Dey",
    timezone: "America/New_York",
    clubDomain: "bengals.com",
    themes: buildThemeSpec({
      darkName: "Jungle Night",
      lightName: "White Bengal",
      darkPrimary: "#E8531E",
      darkPrimaryBright: "#FF7D4D",
      darkSecondary: "#B3B8BF",
      darkSecondaryBright: "#DCE0E6",
      lightBg: "#F9F7F5",
      lightCardAlt: "#F0EBE6",
      lightPrimary: "#B8390E",
      lightPrimaryBright: "#D44211",
      lightSecondary: "#4B5056",
      lightSecondaryBright: "#34383D",
      crestPrimary: "#FB4F14",
      crestSecondary: "#000000"
    }),
    coachesSeed: { hc: "Zac Taylor", oc: "Dan Pitcher", dc: "Al Golden", gm: "Duke Tobin" },
    beatPodcastShows: [
      {
        "id": "bengals_locked_on_bengals",
        "collectionId": 1159723162,
        "name": "Locked On Bengals",
        "fullTitle": "Locked On Bengals - Daily Podcast On The Cincinnati Bengals",
        "hosts": "Locked On Podcast Network, James Rapien, Jake Liscow",
        "network": "Locked On Podcast Network, James Rapien, Jake Liscow",
        "feedUrl": "https://rss.pdrl.fm/8b4258/feeds.simplecast.com/J1A29rxl",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-bengals-daily-podcast-on-the-cincinnati-bengals/id1159723162?uo=4"
      },
      {
        "id": "bengals_hear_that_podcast_growlin",
        "collectionId": 1477129521,
        "name": "Hear That Podcast Growlin'",
        "fullTitle": "Hear That Podcast Growlin': A show about the Cincinnati Bengals",
        "hosts": "Paul Dehner Jr., Jay Morrison",
        "network": "The Athletic",
        "feedUrl": "https://feeds.acast.com/public/shows/68374e7f9bd0275f2c49845e",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/hear-that-podcast-growlin-a-show-about-the/id1477129521?uo=4"
      },
      {
        "id": "bengals_chatterbox_bengals",
        "collectionId": 1652732141,
        "name": "Chatterbox Bengals",
        "fullTitle": "Chatterbox Bengals: A Cincinnati Bengals NFL Podcast",
        "hosts": "Chatterbox Sports",
        "network": "Chatterbox Sports",
        "feedUrl": "https://feed.podbean.com/boxdlunch/feed.xml",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/chatterbox-bengals-a-cincinnati-bengals-nfl-podcast/id1652732141?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "CLE",
    slug: "browns",
    aliases: ["dawgpound"],
    espnId: 5,
    espnAbbr: "cle",
    otcSlug: "cleveland-browns",
    cbsAbbr: "CLE",
    pfrAbbr: "cle",
    city: "Cleveland",
    nickname: "Browns",
    stadium: "Huntington Bank Field",
    brandName: "Browns Dawg Pound",
    timezone: "America/New_York",
    clubDomain: "clevelandbrowns.com",
    themes: buildThemeSpec({
      darkName: "Lakefront Night",
      lightName: "Kardiac Classic",
      darkPrimary: "#E8561A",
      darkPrimaryBright: "#FF804D",
      darkSecondary: "#C49A7A",
      darkSecondaryBright: "#E3BEA2",
      lightBg: "#F8F6F4",
      lightCardAlt: "#EFEAE5",
      lightPrimary: "#4A2B11",
      lightPrimaryBright: "#633B1A",
      lightSecondary: "#B53809",
      lightSecondaryBright: "#942C05",
      crestPrimary: "#311D00",
      crestSecondary: "#FF3C00"
    }),
    coachesSeed: { hc: "Todd Monken", oc: "Travis Switzer", dc: "Mike Rutenberg", gm: "Andrew Berry" },
    beatPodcastShows: [
      {
        "id": "browns_locked_on_browns",
        "collectionId": 1149989450,
        "name": "Locked On Browns",
        "fullTitle": "Locked On Browns - Daily Podcast On The Cleveland Browns",
        "hosts": "Locked On Podcast Network, Spencer German",
        "network": "Locked On Podcast Network, Spencer German",
        "feedUrl": "https://rss.pdrl.fm/bc2558/feeds.simplecast.com/KHgFdYZS",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-browns-daily-podcast-on-the-cleveland-browns/id1149989450?uo=4"
      },
      {
        "id": "browns_orange_and_brown_report",
        "collectionId": 1624920373,
        "name": "Orange and Brown Report",
        "fullTitle": "Orange and Brown Report: A Cleveland Browns Podcast",
        "hosts": "247Sports, Cleveland Browns, Cleveland, Football",
        "network": "247Sports, Cleveland Browns, Cleveland, Football",
        "feedUrl": "https://rss.amperwave.net/v2/feed/audacynetwork/clevelandbrowns",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/orange-and-brown-report-a-cleveland-browns-podcast/id1624920373?uo=4"
      },
      {
        "id": "browns_orange_and_brown_talk",
        "collectionId": 1334701895,
        "name": "Orange and Brown Talk",
        "fullTitle": "Orange and Brown Talk: Cleveland Browns Podcast",
        "hosts": "Cleveland.com - Advance Local",
        "network": "Cleveland.com - Advance Local",
        "feedUrl": "https://feeds.megaphone.fm/orangebrowntalk",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/orange-and-brown-talk-cleveland-browns-podcast/id1334701895?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "PIT",
    slug: "steelers",
    aliases: ["stillers"],
    espnId: 23,
    espnAbbr: "pit",
    otcSlug: "pittsburgh-steelers",
    cbsAbbr: "PIT",
    pfrAbbr: "pit",
    city: "Pittsburgh",
    nickname: "Steelers",
    stadium: "Acrisure Stadium",
    brandName: "Steeler Nation",
    timezone: "America/New_York",
    clubDomain: "steelers.com",
    themes: buildThemeSpec({
      darkName: "Three Rivers Night",
      lightName: "Steel City Gold",
      darkPrimary: "#F2B816",
      darkPrimaryBright: "#FFD34D",
      darkSecondary: "#B3BAC2",
      darkSecondaryBright: "#DCE2E8",
      lightBg: "#F7F6F2",
      lightCardAlt: "#EFECE3",
      lightPrimary: "#1A1A1A",
      lightPrimaryBright: "#333333",
      lightSecondary: "#8A6300",
      lightSecondaryBright: "#6B4B00",
      crestPrimary: "#101820",
      crestSecondary: "#FFB612"
    }),
    coachesSeed: { hc: "Mike McCarthy", oc: "Brian Angelichio", dc: "Patrick Graham", gm: "Omar Khan" },
    beatPodcastShows: [
      {
        "id": "steelers_locked_on_steelers",
        "collectionId": 1140522532,
        "name": "Locked On Steelers",
        "fullTitle": "Locked On Steelers \u2013 Daily Podcast On The Pittsburgh Steelers",
        "hosts": "Locked On Podcast Network, Christopher Carter",
        "network": "Locked On Podcast Network, Christopher Carter",
        "feedUrl": "https://rss.pdrl.fm/cd1f3b/feeds.simplecast.com/y_l5uReM",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-steelers-daily-podcast-on-the-pittsburgh/id1140522532?uo=4"
      },
      {
        "id": "steelers_steel_curtain_network",
        "collectionId": 905962218,
        "name": "Steel Curtain Network",
        "fullTitle": "Steel Curtain Network: A Pittsburgh Steelers podcast",
        "hosts": "FFSN",
        "network": "FFSN",
        "feedUrl": "https://feeds.simplecast.com/uX7rw_2p",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/steel-curtain-network-a-pittsburgh-steelers-podcast/id905962218?uo=4"
      },
      {
        "id": "steelers_black_gold_blueprint",
        "collectionId": 1732507215,
        "name": "Black & Gold Blueprint",
        "fullTitle": "Black & Gold Blueprint: A Pittsburgh Steelers Podcast",
        "hosts": "Roy Countryman",
        "network": "Roy Countryman",
        "feedUrl": "https://feeds.megaphone.fm/RRTET9925285595",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/black-gold-blueprint-a-pittsburgh-steelers-podcast/id1732507215?uo=4"
      },
      {
        "id": "steelers_dk_pittsburgh_sports",
        "collectionId": 1072021022,
        "name": "DK Pittsburgh Sports",
        "fullTitle": "DK Pittsburgh Sports: Daily podcasts on Steelers, Penguins, Pirates!",
        "hosts": "Dejan Kovacevic",
        "network": "Dejan Kovacevic",
        "feedUrl": "https://feeds.simplecast.com/OkvCKc09",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/dk-pittsburgh-sports-daily-podcasts-on-steelers-penguins/id1072021022?uo=4"
      }
    ]
  }),
  // ============================ AFC SOUTH ============================
  makeTeamEntry({
    abbr: "HOU",
    slug: "texans",
    aliases: ["htown"],
    espnId: 34,
    espnAbbr: "hou",
    otcSlug: "houston-texans",
    cbsAbbr: "HOU",
    pfrAbbr: "htx",
    city: "Houston",
    nickname: "Texans",
    stadium: "NRG Stadium",
    brandName: "H-Town Texans",
    timezone: "America/Chicago",
    clubDomain: "houstontexans.com",
    themes: buildThemeSpec({
      darkName: "Deep Steel Night",
      lightName: "Battle Red",
      darkPrimary: "#D93B4E",
      darkPrimaryBright: "#FF6B7D",
      darkSecondary: "#7BA4DB",
      darkSecondaryBright: "#A8C7F0",
      lightBg: "#F5F7FA",
      lightCardAlt: "#EAEFF5",
      lightPrimary: "#03202F",
      lightPrimaryBright: "#0B3952",
      lightSecondary: "#A71930",
      lightSecondaryBright: "#871024",
      crestPrimary: "#03202F",
      crestSecondary: "#A71930"
    }),
    coachesSeed: { hc: "DeMeco Ryans", oc: "Nick Caley", dc: "Matt Burke", gm: "Nick Caserio" },
    beatPodcastShows: [
      {
        "id": "texans_locked_on_texans",
        "collectionId": 1156158142,
        "name": "Locked On Texans",
        "fullTitle": "Locked On Texans - Daily Podcast On The Houston Texans",
        "hosts": "Coty Davis, Locked On Podcast Network, John Hickman",
        "network": "Coty Davis, Locked On Podcast Network, John Hickman",
        "feedUrl": "https://rss.pdrl.fm/de6246/feeds.simplecast.com/eO87ZWbO",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-texans-daily-podcast-on-the-houston-texans/id1156158142?uo=4"
      },
      {
        "id": "texans_texans_on_tap",
        "collectionId": 1706775831,
        "name": "Texans on Tap",
        "fullTitle": "Texans on Tap: A Houston Texans Podcast",
        "hosts": "Space City Pods, Bleav",
        "network": "Space City Pods, Bleav",
        "feedUrl": "https://feeds.simplecast.com/DTDqu9OA",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/texans-on-tap-a-houston-texans-podcast/id1706775831?uo=4"
      },
      {
        "id": "texans_texans_today",
        "collectionId": 6815401698,
        "name": "Texans Today",
        "fullTitle": "Texans Today | Daily Houston Texans Podcast",
        "hosts": "Fan Arch",
        "network": "Fan Arch",
        "feedUrl": "https://feeds.megaphone.fm/BVLLC6295052856",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/texans-today-daily-houston-texans-podcast/id6815401698?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "IND",
    slug: "colts",
    aliases: ["indy"],
    espnId: 11,
    espnAbbr: "ind",
    otcSlug: "indianapolis-colts",
    cbsAbbr: "IND",
    pfrAbbr: "clt",
    city: "Indianapolis",
    nickname: "Colts",
    stadium: "Lucas Oil Stadium",
    brandName: "Colts Nation",
    timezone: "America/Indiana/Indianapolis",
    clubDomain: "colts.com",
    themes: buildThemeSpec({
      darkName: "Indiana Nights",
      lightName: "Speed Blue Classic",
      darkPrimary: "#246BCE",
      darkPrimaryBright: "#63A0FA",
      darkSecondary: "#A5ACAF",
      darkSecondaryBright: "#D4DADD",
      lightBg: "#F5F7FA",
      lightCardAlt: "#E8EEF6",
      lightPrimary: "#002C5F",
      lightPrimaryBright: "#00428C",
      lightSecondary: "#4E5861",
      lightSecondaryBright: "#384047",
      crestPrimary: "#002C5F",
      crestSecondary: "#A2AAAD"
    }),
    coachesSeed: { hc: "Shane Steichen", oc: "Jim Bob Cooter", dc: "Lou Anarumo", gm: "Ed Dodds" },
    beatPodcastShows: [
      {
        "id": "colts_locked_on_colts",
        "collectionId": 1151621306,
        "name": "Locked On Colts",
        "fullTitle": "Locked On Colts - Daily Podcast On The Indianapolis Colts",
        "hosts": "Locked On Podcast Network, Jake Arthur, Zach Hicks",
        "network": "Locked On Podcast Network, Jake Arthur, Zach Hicks",
        "feedUrl": "https://rss.pdrl.fm/9766e6/feeds.simplecast.com/PpDN4Fbf",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-colts-daily-podcast-on-the-indianapolis-colts/id1151621306?uo=4"
      },
      {
        "id": "colts_colts_corner_with_kevin_bowen",
        "collectionId": 1294483334,
        "name": "Colts Corner With Kevin Bowen",
        "fullTitle": "Colts Corner With Kevin Bowen",
        "hosts": "Kevin Bowen",
        "network": "Kevin Bowen",
        "feedUrl": "https://www.omnycontent.com/d/playlist/78a347aa-3282-4ac5-837c-a72300032082/e8b83751-d6f4-4639-9a5e-af2c0122e642/8dff4d90-7f00-4069-9cce-af2c0122e654/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/colts-corner-with-kevin-bowen/id1294483334?uo=4"
      },
      {
        "id": "colts_the_blue_horseshoe",
        "collectionId": 1674217156,
        "name": "The Blue Horseshoe",
        "fullTitle": "The Blue Horseshoe",
        "hosts": "Ryan",
        "network": "Ryan",
        "feedUrl": "https://anchor.fm/s/e72e530/podcast/rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/the-blue-horseshoe/id1674217156?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "JAX",
    slug: "jaguars",
    aliases: ["jags", "jac", "duval"],
    espnId: 30,
    espnAbbr: "jax",
    otcSlug: "jacksonville-jaguars",
    cbsAbbr: "JAC",
    pfrAbbr: "jax",
    city: "Jacksonville",
    nickname: "Jaguars",
    stadium: "EverBank Stadium",
    brandName: "Jags DUUUVAL",
    timezone: "America/New_York",
    clubDomain: "jaguars.com",
    themes: buildThemeSpec({
      darkName: "Duval Night",
      lightName: "Prowler Teal",
      darkPrimary: "#00879A",
      darkPrimaryBright: "#38C8DB",
      darkSecondary: "#D7A22A",
      darkSecondaryBright: "#F2C65C",
      lightBg: "#F3F8F9",
      lightCardAlt: "#E6F1F2",
      lightPrimary: "#006778",
      lightPrimaryBright: "#007E91",
      lightSecondary: "#7D5C10",
      lightSecondaryBright: "#614608",
      crestPrimary: "#006778",
      crestSecondary: "#D7A22A"
    }),
    coachesSeed: { hc: "Liam Coen", oc: "Grant Udinski", dc: "Anthony Campanile", gm: "James Gladstone" },
    beatPodcastShows: [
      {
        "id": "jaguars_locked_on_jaguars",
        "collectionId": 1149175431,
        "name": "Locked On Jaguars",
        "fullTitle": "Locked On Jaguars - Daily Podcast On The Jacksonville Jaguars",
        "hosts": "Locked On Podcast Network, Tony Wiggins",
        "network": "Locked On Podcast Network, Tony Wiggins",
        "feedUrl": "https://rss.pdrl.fm/5b6f8d/feeds.simplecast.com/BgZ7Brxt",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-jaguars-daily-podcast-on-the-jacksonville/id1149175431?uo=4"
      },
      {
        "id": "jaguars_1010_xl_jax_sports_radio",
        "collectionId": 1011442917,
        "name": "1010 XL Jax Sports Radio",
        "fullTitle": "1010 XL Jax Sports Radio",
        "hosts": "1010 XL Jax Sports Radio",
        "network": "1010 XL Jax Sports Radio",
        "feedUrl": "https://feeds.soundcloud.com/users/soundcloud:users:19945124/sounds.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/1010-xl-jax-sports-radio/id1011442917?uo=4"
      },
      {
        "id": "jaguars_jaguars_happy_hour",
        "collectionId": 1479457037,
        "name": "Jaguars Happy Hour",
        "fullTitle": "Jaguars Happy Hour",
        "hosts": "Jacksonville Jaguars",
        "network": "Jacksonville Jaguars",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/e1e6fda3-4a7e-4b46-b749-aeac0018242b/84bc3eef-d7dc-4ed0-b953-aeac0018243e/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/jaguars-happy-hour/id1479457037?uo=4"
      },
      {
        "id": "jaguars_duval_daily",
        "collectionId": 1164993693,
        "name": "Duval Daily",
        "fullTitle": "Duval Daily: A Jacksonville Jaguars Podcast",
        "hosts": "GenJag",
        "network": "GenJag",
        "feedUrl": "https://feeds.redcircle.com/ccb9d288-f663-4159-a278-c8fdda18fab5",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/duval-daily-a-jacksonville-jaguars-podcast/id1164993693?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "TEN",
    slug: "titans",
    aliases: ["titanup"],
    espnId: 10,
    espnAbbr: "ten",
    otcSlug: "tennessee-titans",
    cbsAbbr: "TEN",
    pfrAbbr: "oti",
    city: "Tennessee",
    nickname: "Titans",
    stadium: "Nissan Stadium",
    brandName: "Titan Up",
    timezone: "America/Chicago",
    clubDomain: "tennesseetitans.com",
    themes: buildThemeSpec({
      darkName: "Nashville Night",
      lightName: "Oilers Blue",
      darkPrimary: "#4B92DB",
      darkPrimaryBright: "#78B7F5",
      darkSecondary: "#E34B5D",
      darkSecondaryBright: "#FF7D8C",
      lightBg: "#F4F7FB",
      lightCardAlt: "#E7EEF7",
      lightPrimary: "#0C2340",
      lightPrimaryBright: "#183C6B",
      lightSecondary: "#A81728",
      lightSecondaryBright: "#8A101E",
      crestPrimary: "#0C2340",
      crestSecondary: "#4B92DB"
    }),
    coachesSeed: { hc: "Robert Saleh", oc: "Brian Daboll", dc: "Gus Bradley", gm: "Mike Borgonzi" },
    beatPodcastShows: [
      {
        "id": "titans_locked_on_titans",
        "collectionId": 1151215065,
        "name": "Locked On Titans",
        "fullTitle": "Locked On Titans - Daily Podcast On The Tennessee Titans",
        "hosts": "Locked On Podcast Network, Tyler Rowland",
        "network": "Locked On Podcast Network, Tyler Rowland",
        "feedUrl": "https://rss.pdrl.fm/54f99a/feeds.simplecast.com/ZHgqzawD",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-titans-daily-podcast-on-the-tennessee-titans/id1151215065?uo=4"
      },
      {
        "id": "titans_titans_podcast_network",
        "collectionId": 1245825506,
        "name": "Titans Podcast Network",
        "fullTitle": "Titans Podcast Network | Official Podcasts of the Tennessee Titans",
        "hosts": "Tennessee Titans",
        "network": "Tennessee Titans",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/31142dcb-0076-4343-b172-aeac0126b451/a3093306-f091-44f3-ab3a-aeac0126b469/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/titans-podcast-network-official-podcasts-of/id1245825506?uo=4"
      },
      {
        "id": "titans_no_nonsense",
        "collectionId": 1474123006,
        "name": "No Nonsense",
        "fullTitle": "No Nonsense: A Tennessee Titans Podcast",
        "hosts": "No Nonsense Podcast",
        "network": "No Nonsense Podcast",
        "feedUrl": "https://feeds.redcircle.com/4b5c7458-4737-487f-913c-9c7c781ee887",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/no-nonsense-a-tennessee-titans-podcast/id1474123006?uo=4"
      }
    ]
  }),
  // ============================ AFC WEST ============================
  makeTeamEntry({
    abbr: "KC",
    slug: "chiefs",
    aliases: ["kan"],
    espnId: 12,
    espnAbbr: "kc",
    otcSlug: "kansas-city-chiefs",
    cbsAbbr: "KC",
    pfrAbbr: "kan",
    city: "Kansas City",
    nickname: "Chiefs",
    stadium: "GEHA Field at Arrowhead Stadium",
    brandName: "Chiefs Kingdom",
    timezone: "America/Chicago",
    clubDomain: "chiefs.com",
    themes: buildThemeSpec({
      darkName: "Arrowhead Night",
      lightName: "Red & Gold Classic",
      darkPrimary: "#E31837",
      darkPrimaryBright: "#FF546E",
      darkSecondary: "#FFB81C",
      darkSecondaryBright: "#FFD466",
      lightBg: "#F9F6F4",
      lightCardAlt: "#F2EAE6",
      lightPrimary: "#B8102A",
      lightPrimaryBright: "#D41533",
      lightSecondary: "#8A6200",
      lightSecondaryBright: "#6B4A00",
      crestPrimary: "#E31837",
      crestSecondary: "#FFB81C"
    }),
    coachesSeed: { hc: "Andy Reid", oc: "Eric Bieniemy", dc: "Steve Spagnuolo", gm: "Brett Veach" },
    beatPodcastShows: [
      {
        "id": "chiefs_locked_on_chiefs",
        "collectionId": 1141081555,
        "name": "Locked On Chiefs",
        "fullTitle": "Locked On Chiefs - Daily Podcast On The Kansas City Chiefs",
        "hosts": "Chris Clark, Locked On Podcast Network, Ryan Tracy",
        "network": "Chris Clark, Locked On Podcast Network, Ryan Tracy",
        "feedUrl": "https://rss.pdrl.fm/194e78/feeds.simplecast.com/9czLVzrJ",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-chiefs-daily-podcast-on-the-kansas-city-chiefs/id1141081555?uo=4"
      },
      {
        "id": "chiefs_kc_sports_network",
        "collectionId": 1530866619,
        "name": "KC Sports Network",
        "fullTitle": "KC Sports Network: Kansas City Chiefs Podcasts",
        "hosts": "KC Sports Network",
        "network": "KC Sports Network",
        "feedUrl": "https://rss.pdrl.fm/8d7cde/feeds.simplecast.com/BJf5DYgc",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/kc-sports-network-kansas-city-chiefs-podcasts/id1530866619?uo=4"
      },
      {
        "id": "chiefs_arrowhead_addict",
        "collectionId": 1454555052,
        "name": "Arrowhead Addict",
        "fullTitle": "Arrowhead Addict: A Kansas City Chiefs Podcast",
        "hosts": "FanSided Podcasts",
        "network": "FanSided Podcasts",
        "feedUrl": "https://feeds.redcircle.com/1e82f8a1-8697-44b8-9f41-a45fada500f4",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/arrowhead-addict-a-kansas-city-chiefs-podcast/id1454555052?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "DEN",
    slug: "broncos",
    aliases: ["milehigh"],
    espnId: 7,
    espnAbbr: "den",
    otcSlug: "denver-broncos",
    cbsAbbr: "DEN",
    pfrAbbr: "den",
    city: "Denver",
    nickname: "Broncos",
    stadium: "Empower Field at Mile High",
    brandName: "Broncos Country",
    timezone: "America/Denver",
    clubDomain: "denverbroncos.com",
    themes: buildThemeSpec({
      darkName: "Mile High Night",
      lightName: "Orange Crush",
      darkPrimary: "#EB5621",
      darkPrimaryBright: "#FF7D4D",
      darkSecondary: "#7EA5D9",
      darkSecondaryBright: "#ADC9F0",
      lightBg: "#F5F7FA",
      lightCardAlt: "#EAEFF5",
      lightPrimary: "#002244",
      lightPrimaryBright: "#0D3866",
      lightSecondary: "#B8390C",
      lightSecondaryBright: "#962C07",
      crestPrimary: "#FB4F14",
      crestSecondary: "#002244"
    }),
    coachesSeed: { hc: "Sean Payton", oc: "Davis Webb", dc: "Vance Joseph", gm: "George Paton" },
    beatPodcastShows: [
      {
        "id": "broncos_locked_on_broncos",
        "collectionId": 1146588641,
        "name": "Locked On Broncos",
        "fullTitle": "Locked On Broncos - Daily Podcast On The Denver Broncos",
        "hosts": "Locked On Podcast Network, Cody Roark, Sayre Bedinger",
        "network": "Locked On Podcast Network, Cody Roark, Sayre Bedinger",
        "feedUrl": "https://rss.pdrl.fm/ed7d56/feeds.simplecast.com/f6CBcmwn",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-broncos-daily-podcast-on-the-denver-broncos/id1146588641?uo=4"
      },
      {
        "id": "broncos_dnvr_denver_broncos_podcast",
        "collectionId": 1067992218,
        "name": "DNVR Denver Broncos Podcast",
        "fullTitle": "DNVR Denver Broncos Podcast",
        "hosts": "ALLCITY Network, DNVR Sports",
        "network": "ALLCITY Network, DNVR Sports",
        "feedUrl": "https://feeds.simplecast.com/w3d46li7",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/dnvr-denver-broncos-podcast/id1067992218?uo=4"
      },
      {
        "id": "broncos_broncos_country_tonight",
        "collectionId": 1477515380,
        "name": "Broncos Country Tonight",
        "fullTitle": "Broncos Country Tonight",
        "hosts": "Ryan Edwards, Benjamin Allbright",
        "network": "KOA 850 AM & 94.1 FM",
        "feedUrl": "https://www.omnycontent.com/d/playlist/98a2599f-cd9b-4f2a-9be4-b22c00e585f2/c3ec75a8-e2e0-4425-97f2-b3ec01744218/750c02de-9fcf-4ebc-bd80-b3ec0174421f/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/broncos-country-tonight/id1477515380?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "LAC",
    slug: "chargers",
    aliases: ["bolts"],
    espnId: 24,
    espnAbbr: "lac",
    otcSlug: "los-angeles-chargers",
    cbsAbbr: "LAC",
    pfrAbbr: "sdg",
    city: "Los Angeles",
    nickname: "Chargers",
    stadium: "SoFi Stadium",
    brandName: "Chargers Bolt Up",
    timezone: "America/Los_Angeles",
    clubDomain: "chargers.com",
    excludeGenericCity: true,
    themes: buildThemeSpec({
      darkName: "SoFi Bolt Night",
      lightName: "Powder Blue Classic",
      darkPrimary: "#0088D1",
      darkPrimaryBright: "#47B8F5",
      darkSecondary: "#FFC20E",
      darkSecondaryBright: "#FFDA5C",
      lightBg: "#F3F8FC",
      lightCardAlt: "#E6F0F8",
      lightPrimary: "#005F94",
      lightPrimaryBright: "#0074B5",
      lightSecondary: "#8A6300",
      lightSecondaryBright: "#6B4B00",
      crestPrimary: "#0080C6",
      crestSecondary: "#FFC20E"
    }),
    coachesSeed: { hc: "Jim Harbaugh", oc: "Mike McDaniel", dc: "Chris O'Leary", gm: "Joe Hortiz" },
    beatPodcastShows: [
      {
        "id": "chargers_locked_on_chargers",
        "collectionId": 1151558476,
        "name": "Locked On Chargers",
        "fullTitle": "Locked On Chargers - Daily Podcast On The Los Angeles Chargers",
        "hosts": "Locked On Podcast Network, David Droegemeier, Daniel Wade",
        "network": "Locked On Podcast Network, David Droegemeier, Daniel Wade",
        "feedUrl": "https://rss.pdrl.fm/d1cedf/feeds.simplecast.com/A8M6ytRb",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-chargers-daily-podcast-on-the-los-angeles/id1151558476?uo=4"
      },
      {
        "id": "chargers_guilty_as_charged",
        "collectionId": 1497748763,
        "name": "Guilty As Charged",
        "fullTitle": "Guilty As Charged: An LA Chargers Podcast",
        "hosts": "Blue Wire",
        "network": "Blue Wire",
        "feedUrl": "https://feeds.simplecast.com/5NvjSmVV",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/guilty-as-charged-an-la-chargers-podcast/id1497748763?uo=4"
      },
      {
        "id": "chargers_chargers_podcast_network",
        "collectionId": 1268765985,
        "name": "Chargers Podcast Network",
        "fullTitle": "Chargers Podcast Network",
        "hosts": "Los Angeles Chargers",
        "network": "Los Angeles Chargers",
        "feedUrl": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/01891723-b9f7-459c-a03c-aeac01364986/46e9a45b-cb89-4c6d-a54a-aeac01364994/podcast.rss",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/chargers-podcast-network/id1268765985?uo=4"
      },
      {
        "id": "chargers_the_lightning_round",
        "collectionId": 999565022,
        "name": "The Lightning Round",
        "fullTitle": "The Lightning Round: A Los Angeles Chargers Podcast",
        "hosts": "FFSN",
        "network": "FFSN",
        "feedUrl": "https://feeds.megaphone.fm/bolts-from-the-blue-chargers",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/the-lightning-round-a-los-angeles-chargers-podcast/id999565022?uo=4"
      }
    ]
  }),
  makeTeamEntry({
    abbr: "LV",
    slug: "raiders",
    aliases: ["lvr", "oak", "silverandblack"],
    espnId: 13,
    espnAbbr: "lv",
    otcSlug: "las-vegas-raiders",
    cbsAbbr: "LV",
    pfrAbbr: "rai",
    city: "Las Vegas",
    nickname: "Raiders",
    stadium: "Allegiant Stadium",
    brandName: "Raider Nation",
    timezone: "America/Los_Angeles",
    clubDomain: "raiders.com",
    themes: buildThemeSpec({
      darkName: "Death Star Black",
      lightName: "Silver & Black",
      darkPrimary: "#A5ACAF",
      darkPrimaryBright: "#D4DADD",
      darkSecondary: "#8C969E",
      darkSecondaryBright: "#BCC6CE",
      lightBg: "#F5F6F7",
      lightCardAlt: "#EAECEF",
      lightPrimary: "#14171A",
      lightPrimaryBright: "#2E343B",
      lightSecondary: "#4E575E",
      lightSecondaryBright: "#383F45",
      crestPrimary: "#101820",
      crestSecondary: "#A5ACAF"
    }),
    coachesSeed: { hc: "Klint Kubiak", oc: "Andrew Janocko", dc: "Rob Leonard", gm: "John Spytek" },
    beatPodcastShows: [
      {
        "id": "raiders_locked_on_raiders",
        "collectionId": 1139751780,
        "name": "Locked On Raiders",
        "fullTitle": "Locked On Raiders - Daily Podcast On The Las Vegas Raiders",
        "hosts": "Locked On Podcast Network, Your Boy Q",
        "network": "Locked On Podcast Network, Your Boy Q",
        "feedUrl": "https://rss.pdrl.fm/427f18/feeds.simplecast.com/FW_wEF1P",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/locked-on-raiders-daily-podcast-on-the-las-vegas-raiders/id1139751780?uo=4"
      },
      {
        "id": "raiders_las_vegas_raiders_insider",
        "collectionId": 1683302878,
        "name": "Las Vegas Raiders Insider",
        "fullTitle": "Las Vegas Raiders Insider: A Raiders podcast network",
        "hosts": "Pro Football Insiders, Bleav Network",
        "network": "Pro Football Insiders, Bleav Network",
        "feedUrl": "https://feeds.simplecast.com/gBQiZMcH",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/las-vegas-raiders-insider-a-raiders-podcast-network/id1683302878?uo=4"
      },
      {
        "id": "raiders_the_autumn_windbags",
        "collectionId": 1544222518,
        "name": "The Autumn Windbags",
        "fullTitle": "The Autumn Windbags: The Best Las Vegas Raiders Podcast Ever!",
        "hosts": "The Autumn Windbags",
        "network": "The Autumn Windbags",
        "feedUrl": "https://feeds.simplecast.com/P5UD4tGc",
        "appleShowUrl": "https://podcasts.apple.com/us/podcast/the-autumn-windbags-the-best-las-vegas-raiders-podcast-ever/id1544222518?uo=4"
      }
    ]
  })
];
var TEAM_REGISTRY = Object.fromEntries(ALL_NFL_TEAMS.map((t) => [t.abbr, t]));
var TEAM_BY_SLUG = Object.fromEntries(ALL_NFL_TEAMS.map((t) => [t.slug, t]));
var ALIAS_TO_TEAM = /* @__PURE__ */ new Map();
for (const team of ALL_NFL_TEAMS) {
  ALIAS_TO_TEAM.set(team.abbr.toLowerCase(), team);
  ALIAS_TO_TEAM.set(team.slug.toLowerCase(), team);
  ALIAS_TO_TEAM.set(team.espnAbbr.toLowerCase(), team);
  ALIAS_TO_TEAM.set(team.cbsAbbr.toLowerCase(), team);
  ALIAS_TO_TEAM.set(team.pfrAbbr.toLowerCase(), team);
  ALIAS_TO_TEAM.set(team.nickname.toLowerCase(), team);
  for (const a of team.aliases || []) {
    ALIAS_TO_TEAM.set(String(a).toLowerCase(), team);
  }
}
var EXTRA_CANONICAL_TEAM_ALIASES = {
  la: "LAR",
  stl: "LAR",
  sd: "LAC",
  oak: "LV",
  wsh: "WAS",
  jac: "JAX",
  arz: "ARI",
  blt: "BAL",
  clv: "CLE",
  hst: "HOU",
  gnb: "GB",
  kan: "KC",
  nwe: "NE",
  nor: "NO",
  sfo: "SF",
  tam: "TB",
  ram: "LAR",
  rav: "BAL",
  crd: "ARI",
  htx: "HOU",
  clt: "IND",
  oti: "TEN",
  rai: "LV",
  sdg: "LAC"
};
for (const [alias, canonical] of Object.entries(EXTRA_CANONICAL_TEAM_ALIASES)) {
  if (!ALIAS_TO_TEAM.has(alias) && TEAM_REGISTRY[canonical]) {
    ALIAS_TO_TEAM.set(alias, TEAM_REGISTRY[canonical]);
  }
}
function normalizeAnyTeamAbbr(raw = "") {
  const clean = String(raw || "").trim().toLowerCase();
  if (!clean) return "SF";
  const hit = ALIAS_TO_TEAM.get(clean);
  return hit ? hit.abbr : clean.toUpperCase();
}
__name(normalizeAnyTeamAbbr, "normalizeAnyTeamAbbr");
function getTeamByAbbr(abbr = "SF") {
  const key = normalizeAnyTeamAbbr(abbr);
  return TEAM_REGISTRY[key] || TEAM_REGISTRY.SF;
}
__name(getTeamByAbbr, "getTeamByAbbr");
function getTeamBySlug(slug = "49ers") {
  const clean = String(slug || "").trim().toLowerCase();
  return TEAM_BY_SLUG[clean] || ALIAS_TO_TEAM.get(clean) || TEAM_REGISTRY.SF;
}
__name(getTeamBySlug, "getTeamBySlug");
function resolveTeamConfig(input = null) {
  if (!input) return getActiveTeamConfig();
  if (typeof input === "object" && input.abbr && TEAM_REGISTRY[input.abbr]) {
    return TEAM_REGISTRY[input.abbr];
  }
  const clean = String(input || "").trim().toLowerCase();
  return ALIAS_TO_TEAM.get(clean) || TEAM_REGISTRY.SF;
}
__name(resolveTeamConfig, "resolveTeamConfig");
function resolveExplicitQueryTeam(search = "") {
  const params = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  const queryTeam = params.get("team");
  if (!queryTeam) return null;
  return ALIAS_TO_TEAM.get(queryTeam.trim().toLowerCase()) || null;
}
__name(resolveExplicitQueryTeam, "resolveExplicitQueryTeam");
function isNflHubHost(hostname = "") {
  const host = String(hostname || "").trim().toLowerCase().split(":")[0];
  return host === "nfl.joshal.com" || host === "nfl-joshal.pages.dev" || host.endsWith(".nfl-joshal.pages.dev");
}
__name(isNflHubHost, "isNflHubHost");
function isNflHubMode(locationLike = typeof window !== "undefined" ? window.location : null) {
  if (typeof globalThis !== "undefined" && globalThis.__NFL_HUB_MODE__ === true) {
    return true;
  }
  const host = String(locationLike?.hostname || "").trim().toLowerCase();
  return isNflHubHost(host);
}
__name(isNflHubMode, "isNflHubMode");
function resolveTeamFromHostname(hostname = "", search = "") {
  const qHit = resolveExplicitQueryTeam(search);
  if (qHit) return qHit;
  const host = String(hostname || "").trim().toLowerCase();
  const match = host.match(/^([a-z0-9-]+)\.joshal\.com$/);
  if (match) {
    const sub = match[1];
    const hit = ALIAS_TO_TEAM.get(sub);
    if (hit) return hit;
  }
  return TEAM_REGISTRY.SF;
}
__name(resolveTeamFromHostname, "resolveTeamFromHostname");
var activeTeamSingleton = TEAM_REGISTRY.SF;
function getActiveTeamConfig() {
  if (typeof globalThis !== "undefined" && globalThis.__ACTIVE_TEAM_SLUG__) {
    const resolved = getTeamBySlug(globalThis.__ACTIVE_TEAM_SLUG__);
    if (resolved) return resolved;
  }
  if (typeof window !== "undefined" && window.location) {
    const fromLoc = resolveTeamFromHostname(window.location.hostname, window.location.search);
    if (fromLoc && (window.location.hostname.endsWith(".joshal.com") || new URLSearchParams(window.location.search).has("team"))) {
      activeTeamSingleton = fromLoc;
      return fromLoc;
    }
  }
  return activeTeamSingleton;
}
__name(getActiveTeamConfig, "getActiveTeamConfig");
function buildTeamCssVarsStyleBlock(teamInput = null) {
  const team = resolveTeamConfig(teamInput);
  const d = team.themes.dark;
  const l = team.themes.light;
  const dPrimRgb = hexToRgbTriplet(d.primary);
  const dPrimBrightRgb = hexToRgbTriplet(d.primaryBright);
  const dSecRgb = hexToRgbTriplet(d.secondary);
  const dSecBrightRgb = hexToRgbTriplet(d.secondaryBright);
  const dOnPrimary = computeOnPrimaryInk(d.primary, d.primaryBright);
  const lPrimRgb = hexToRgbTriplet(l.primary);
  const lPrimBrightRgb = hexToRgbTriplet(l.primaryBright);
  const lSecRgb = hexToRgbTriplet(l.secondary);
  const lSecBrightRgb = hexToRgbTriplet(l.secondaryBright);
  const lOnPrimary = computeOnPrimaryInk(l.primary, l.primaryBright);
  return `:root{--bg-primary:${d.bgPrimary};--bg-elevated:${d.bgElevated};--bg-card-alt:${d.bgCardAlt};--bg-input:${d.bgInput};--bg-header:${d.bgHeader};--bg-glass:${d.bgGlass};--scarlet:${d.primary};--scarlet-bright:${d.primaryBright};--scarlet-soft:${d.primarySoft};--gold:${d.secondary};--gold-bright:${d.secondaryBright};--gold-soft:${d.secondarySoft};--gold-border:${d.secondaryBorder};--bg-glow-primary:${d.glowPrimary};--bg-glow-secondary:${d.glowSecondary};--primary-rgb:${dPrimRgb};--primary-bright-rgb:${dPrimBrightRgb};--secondary-rgb:${dSecRgb};--secondary-bright-rgb:${dSecBrightRgb};--on-primary:${dOnPrimary};--dossier-hero-glow-primary:rgba(${dPrimRgb},0.18);--dossier-hero-glow-secondary:rgba(${dSecRgb},0.12);}[data-theme="light"]{--bg-primary:${l.bgPrimary};--bg-elevated:${l.bgElevated};--bg-card-alt:${l.bgCardAlt};--bg-input:${l.bgInput};--bg-header:${l.bgHeader};--bg-glass:${l.bgGlass};--scarlet:${l.primary};--scarlet-bright:${l.primaryBright};--scarlet-soft:${l.primarySoft};--gold:${l.secondary};--gold-bright:${l.secondaryBright};--gold-soft:${l.secondarySoft};--gold-border:${l.secondaryBorder};--bg-glow-primary:${l.glowPrimary};--bg-glow-secondary:${l.glowSecondary};--primary-rgb:${lPrimRgb};--primary-bright-rgb:${lPrimBrightRgb};--secondary-rgb:${lSecRgb};--secondary-bright-rgb:${lSecBrightRgb};--on-primary:${lOnPrimary};--dossier-hero-glow-primary:rgba(${lPrimRgb},0.12);--dossier-hero-glow-secondary:rgba(${lSecRgb},0.14);}`;
}
__name(buildTeamCssVarsStyleBlock, "buildTeamCssVarsStyleBlock");
function isOfficialTeamHost(hostname = "") {
  const host = String(hostname || "").trim().toLowerCase();
  const m = host.match(/^([a-z0-9-]+)\.joshal\.com$/);
  if (!m) return false;
  return Boolean(TEAM_BY_SLUG[m[1]]);
}
__name(isOfficialTeamHost, "isOfficialTeamHost");
function buildNflHubManifest({ appleTouchIconSrc = "./nfl-apple-touch-icon.png" } = {}) {
  return {
    name: "NFL Team Hub",
    short_name: "NFL",
    description: "All 32 NFC and AFC franchise hubs",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#080B10",
    theme_color: "#080B10",
    icons: [
      {
        src: appleTouchIconSrc,
        sizes: "180x180",
        type: "image/png"
      },
      {
        src: "./nfl-icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any maskable"
      },
      {
        src: "./nfl-icon.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "any maskable"
      }
    ]
  };
}
__name(buildNflHubManifest, "buildNflHubManifest");
var NFL_COACHES_SEED = {
  ARI: { hc: "Mike LaFleur", oc: "Nathaniel Hackett", dc: "Nick Rallis", gm: "Monti Ossenfort" },
  ATL: { hc: "Kevin Stefanski", oc: "Tommy Rees", dc: "Jeff Ulbrich", gm: "Ian Cunningham" },
  BAL: { hc: "Jesse Minter", oc: "Declan Doyle", dc: "Anthony Weaver", gm: "Eric DeCosta" },
  BUF: { hc: "Joe Brady", oc: "Pete Carmichael Jr.", dc: "Jim Leonhard", gm: "Brandon Beane" },
  CAR: { hc: "Dave Canales", oc: "Brad Idzik", dc: "Todd Wash", gm: "Dan Morgan" },
  CHI: { hc: "Ben Johnson", oc: "Press Taylor", dc: "Dennis Allen", gm: "Ryan Poles" },
  CIN: { hc: "Zac Taylor", oc: "Dan Pitcher", dc: "Al Golden", gm: "Duke Tobin" },
  CLE: { hc: "Todd Monken", oc: "Travis Switzer", dc: "Mike Rutenberg", gm: "Andrew Berry" },
  DAL: { hc: "Brian Schottenheimer", oc: "Klayton Adams", dc: "Christian Parker", gm: "Jerry Jones" },
  DEN: { hc: "Sean Payton", oc: "Davis Webb", dc: "Vance Joseph", gm: "George Paton" },
  DET: { hc: "Dan Campbell", oc: "Drew Petzing", dc: "Kelvin Sheppard", gm: "Brad Holmes" },
  GB: { hc: "Matt LaFleur", oc: "Adam Stenavich", dc: "Jonathan Gannon", gm: "Brian Gutekunst" },
  HOU: { hc: "DeMeco Ryans", oc: "Nick Caley", dc: "Matt Burke", gm: "Nick Caserio" },
  IND: { hc: "Shane Steichen", oc: "Jim Bob Cooter", dc: "Lou Anarumo", gm: "Ed Dodds" },
  JAX: { hc: "Liam Coen", oc: "Grant Udinski", dc: "Anthony Campanile", gm: "James Gladstone" },
  KC: { hc: "Andy Reid", oc: "Eric Bieniemy", dc: "Steve Spagnuolo", gm: "Brett Veach" },
  LAC: { hc: "Jim Harbaugh", oc: "Mike McDaniel", dc: "Chris O'Leary", gm: "Joe Hortiz" },
  LAR: { hc: "Sean McVay", oc: "Nathan Scheelhaase", dc: "Chris Shula", gm: "Les Snead" },
  LV: { hc: "Klint Kubiak", oc: "Andrew Janocko", dc: "Rob Leonard", gm: "John Spytek" },
  MIA: { hc: "Jeff Hafley", oc: "Bobby Slowik", dc: "Sean Duggan", gm: "Jon-Eric Sullivan" },
  MIN: { hc: "Kevin O'Connell", oc: "Wes Phillips", dc: "Brian Flores", gm: "Nolan Teasley" },
  NE: { hc: "Mike Vrabel", oc: "Josh McDaniels", dc: "Zak Kuhr", gm: "Eliot Wolf" },
  NO: { hc: "Kellen Moore", oc: "Doug Nussmeier", dc: "Brandon Staley", gm: "Mickey Loomis" },
  NYG: { hc: "John Harbaugh", oc: "Matt Nagy", dc: "Dennard Wilson", gm: "Joe Schoen" },
  NYJ: { hc: "Aaron Glenn", oc: "Frank Reich", dc: "Brian Duker", gm: "Darren Mougey" },
  PHI: { hc: "Nick Sirianni", oc: "Sean Mannion", dc: "Vic Fangio", gm: "Howie Roseman" },
  PIT: { hc: "Mike McCarthy", oc: "Brian Angelichio", dc: "Patrick Graham", gm: "Omar Khan" },
  SEA: { hc: "Mike Macdonald", oc: "Brian Fleury", dc: "Aden Durde", gm: "John Schneider" },
  SF: { hc: "Kyle Shanahan", oc: "Klay Kubiak", dc: "Raheem Morris", gm: "John Lynch" },
  TB: { hc: "Todd Bowles", oc: "Zac Robinson", dc: "Todd Bowles", gm: "Jason Licht" },
  TEN: { hc: "Robert Saleh", oc: "Brian Daboll", dc: "Gus Bradley", gm: "Mike Borgonzi" },
  WAS: { hc: "Dan Quinn", oc: "David Blough", dc: "Daronte Jones", gm: "Adam Peters" }
};
function hasCrossTeam49ersLeak(text = "", teamInput = null, oppAbbr = "") {
  const activeTeam = resolveTeamConfig(teamInput || getActiveTeamConfig());
  const cleanOpp = String(oppAbbr || "").toUpperCase().trim();
  if (activeTeam.abbr === "SF" || cleanOpp === "SF") return false;
  const hay = String(text || "");
  if (!hay) return false;
  return /\b(?:kyle\s+shanahan|raheem\s+morris|klay\s+kubiak|john\s+lynch|levi['’]?s\s+stadium|san\s+francisco\s+49ers|49ers\s+faithful|49ers\.joshal\.com|overthecap\.com\/salary-cap\/san-francisco-49ers)\b/i.test(
    hay
  );
}
__name(hasCrossTeam49ersLeak, "hasCrossTeam49ersLeak");
var OTHER_COACH_REGEX_CACHE = /* @__PURE__ */ new Map();
function hasCrossOpponentCoachLeak(text = "", teamInput = null, oppAbbr = "") {
  const hay = String(text || "").trim();
  if (!hay) return false;
  const activeTeam = resolveTeamConfig(teamInput || getActiveTeamConfig());
  const cleanSelf = String(activeTeam?.abbr || "").toUpperCase().trim();
  const cleanOpp = String(oppAbbr || "").toUpperCase().trim();
  if (!cleanOpp || cleanOpp === "TBD" || cleanOpp === "BYE") return false;
  const allowedAbbrs = /* @__PURE__ */ new Set([cleanSelf, cleanOpp]);
  const allowedNames = /* @__PURE__ */ new Set();
  for (const ab of allowedAbbrs) {
    const seed = NFL_COACHES_SEED[ab];
    if (!seed) continue;
    for (const role of ["hc", "oc", "dc"]) {
      const nm = String(seed[role] || "").trim().toLowerCase();
      if (nm) allowedNames.add(nm);
    }
  }
  for (const [abbr, seed] of Object.entries(NFL_COACHES_SEED)) {
    if (allowedAbbrs.has(abbr) || !seed) continue;
    for (const role of ["hc", "oc", "dc"]) {
      const fullName = String(seed[role] || "").trim();
      if (!fullName || fullName.split(/\s+/).length < 2) continue;
      const lower = fullName.toLowerCase();
      if (allowedNames.has(lower)) continue;
      let rx = OTHER_COACH_REGEX_CACHE.get(lower);
      if (!rx) {
        const escaped = fullName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
        rx = new RegExp(`\\b${escaped}\\b`, "i");
        OTHER_COACH_REGEX_CACHE.set(lower, rx);
      }
      if (rx.test(hay)) return true;
    }
  }
  return false;
}
__name(hasCrossOpponentCoachLeak, "hasCrossOpponentCoachLeak");

// ../scripts/lib/teamMediaFeeds.mjs
var USA_TODAY_WIRE_SLUG_BY_ABBR = Object.freeze({
  ARI: "cardswire",
  ATL: "thefalconswire",
  BAL: "ravenswire",
  BUF: "billswire",
  CAR: "pantherswire",
  CHI: "bearswire",
  CIN: "bengalswire",
  CLE: "brownswire",
  DAL: "cowboyswire",
  DEN: "broncoswire",
  DET: "lionswire",
  GB: "packerswire",
  HOU: "texanswire",
  IND: "coltswire",
  JAX: "jaguarswire",
  KC: "chiefswire",
  LAC: "chargerswire",
  LAR: "theramswire",
  LV: "raiderswire",
  MIA: "dolphinswire",
  MIN: "vikingswire",
  NE: "patriotswire",
  NO: "saintswire",
  NYG: "giantswire",
  NYJ: "jetswire",
  PHI: "eagleswire",
  PIT: "steelerswire",
  SEA: "seahawkswire",
  SF: "ninerswire",
  TB: "bucswire",
  TEN: "titanswire",
  WAS: "commanderswire"
});
var EXTRA_TEAM_BEAT_RSS_BY_ABBR = Object.freeze({
  SF: [
    { outletId: "nbcsba", outletName: "NBC Sports Bay Area", url: "https://www.nbcsportsbayarea.com/nfl/san-francisco-49ers/?rss=1", trustTier: 1 },
    { outletId: "49ers_webzone", outletName: "49ers Webzone", url: "https://feeds.feedburner.com/49erswebzone", trustTier: 2 },
    { outletId: "sf_standard", outletName: "The SF Standard", url: "https://www.sfstandard.com/sports/feed/", trustTier: 2, filterByTeam: true },
    { outletId: "knbr_radio", outletName: "KNBR", url: "https://www.knbr.com/category/49ers/feed/", trustTier: 2 }
  ],
  PHI: [
    { outletId: "nbcs_phi", outletName: "NBC Sports Philadelphia", url: "https://www.nbcsportsphiladelphia.com/nfl/philadelphia-eagles/?rss=1", trustTier: 1 }
  ],
  NE: [
    { outletId: "nbcs_bos", outletName: "NBC Sports Boston", url: "https://www.nbcsportsboston.com/nfl/new-england-patriots/?rss=1", trustTier: 1 }
  ],
  CHI: [
    { outletId: "nbcs_chi", outletName: "NBC Sports Chicago", url: "https://www.nbcsportschicago.com/nfl/chicago-bears/?rss=1", trustTier: 1 }
  ],
  WAS: [
    { outletId: "nbcs_was", outletName: "NBC4 Washington", url: "https://www.nbcwashington.com/tag/washington-commanders/feed/", trustTier: 1, filterByTeam: true }
  ]
});
var NATIONAL_YOUTUBE_FEEDS = Object.freeze([
  { id: "nfl_official", channelId: "UCDVYQ4Zhbm3S2dlz7P1GBDg", name: "NFL", handle: "@NFL", category: "highlights", embeddable: false, trustTier: 1, feedMode: "uulf" },
  { id: "nfl_films", channelId: "UCY3NEq2LYrmdoGkevo9BH5A", name: "NFL Films", handle: "@NFLFilms", category: "highlights", embeddable: false, trustTier: 1, feedMode: "uulf" },
  { id: "all_22_films", channelId: "UC7Dbn36zT6XjfBh9YDLmGIg", name: "All_22_Films", handle: "@All_22_Films", category: "film", embeddable: true, trustTier: 2, feedMode: "uulf" },
  { id: "jackson_krueger", channelId: "UC9LrQByjJFCGqUgvylTiVLQ", name: "Jackson Krueger Sports", handle: "@JacksonKruegerSports", category: "film", embeddable: true, trustTier: 2, feedMode: "uulf" },
  { id: "kurt_warner_studyball", channelId: "UCI9A2lRNGq52OUWgPtuYbIQ", name: "Kurt Warner's Study Ball", handle: "@kurtwarnerqbc", category: "film", embeddable: true, trustTier: 1, feedMode: "uulf" },
  { id: "the_qb_school", channelId: "UCGfxHp2yuimtLsFaq1r7aIQ", name: "The QB School", handle: "@TheQBSchool", category: "film", embeddable: true, trustTier: 1, feedMode: "uulf" },
  { id: "pff_official_yt", channelId: "UCY-IDqcyz8tev_jmRboQRsg", name: "Pro Football Focus", handle: "@ProFootballFocus", category: "film", embeddable: true, trustTier: 1, feedMode: "uulf" },
  { id: "sumersports_yt", channelId: "UCV2zhEdAxJqjQjY63TXzsrw", name: "SumerSports", handle: "@SumerSports", category: "film", embeddable: true, trustTier: 1, feedMode: "uulf" },
  { id: "bootleg_football", channelId: "UCWSxLqyVmZ2b8LDNMucX3uw", name: "Bootleg Football", handle: "@BootlegFootball", category: "film", embeddable: true, trustTier: 2, feedMode: "uulf" },
  { id: "check_the_mic", channelId: "UCD7ft3cvhVZmkED0FwwqADg", name: "Check the Mic", handle: "@CheckTheMic", category: "film", embeddable: true, trustTier: 2, feedMode: "uulf" },
  { id: "brett_kollmann", channelId: "UCYzfVBuCfGz-oF3aOCGgOmw", name: "Brett Kollmann", handle: "@BrettKollmann", category: "film", embeddable: true, trustTier: 2, feedMode: "all" },
  { id: "alex_rollins", channelId: "UCSnTko7TBHGlGlA7yvzQVpA", name: "Alex Rollins", handle: "@AlexRollinsNFL", category: "film", embeddable: true, trustTier: 2, feedMode: "uulf" }
]);
var NATIONAL_FILM_ANALYTICS_RSS_FEEDS = Object.freeze([
  {
    id: "matchquarters",
    name: "MatchQuarters",
    author: "Cody Alexander",
    handle: "@The_Coach_A",
    profileUrl: "https://www.matchquarters.com",
    url: "https://www.matchquarters.com/feed",
    category: "film",
    trustTier: 1,
    checkSubstackPaywall: false,
    allowLeagueWideFilmOnly: false,
    maxAgeDays: 14
  },
  {
    id: "pff_news",
    name: "PFF",
    author: "Pro Football Focus",
    handle: "@PFF",
    profileUrl: "https://www.pff.com/news",
    url: "https://www.pff.com/feed",
    category: "film",
    trustTier: 1,
    checkSubstackPaywall: false,
    allowLeagueWideFilmOnly: false,
    maxAgeDays: 10
  },
  {
    id: "unexpected_points",
    name: "Unexpected Points",
    author: "Kevin Cole",
    handle: "@KevinCole___",
    profileUrl: "https://www.unexpectedpoints.com",
    url: "https://unexpectedpoints.substack.com/feed",
    category: "film",
    trustTier: 1,
    checkSubstackPaywall: true,
    allowLeagueWideFilmOnly: false,
    maxAgeDays: 14
  },
  {
    id: "coach_dan_casey",
    name: "Coach Dan Casey",
    author: "Coach Dan Casey",
    handle: "@CoachDanCasey",
    profileUrl: "https://coachdancasey.substack.com",
    url: "https://coachdancasey.substack.com/feed",
    category: "film",
    trustTier: 2,
    checkSubstackPaywall: true,
    allowLeagueWideFilmOnly: false,
    maxAgeDays: 14
  }
]);
var TEAM_CURATED_YOUTUBE_CHANNELS_BY_ABBR = Object.freeze({
  ARI: [{ id: "UCzNfiKcvNjLHljohEkO83Rg", name: "Arizona Cardinals", handle: "@azcardinals", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  ATL: [{ id: "UCzjCfV3LHyarKbdb-2ScGZg", name: "Atlanta Falcons", handle: "@AtlantaFalcons", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  BAL: [{ id: "UCbpj2JAUMb8G_oQQFPeGrhg", name: "Baltimore Ravens", handle: "@BaltimoreRavens", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  BUF: [{ id: "UCcEvCxUe2Sm5W6MliEUv0vg", name: "Buffalo Bills", handle: "@buffalobills", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  CAR: [{ id: "UC6vl4XAyO5mZLczhFC8MgpA", name: "Carolina Panthers", handle: "@CarolinaPanthers", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  CHI: [{ id: "UCP0Cdc6moLMyDJiO0s-yhbQ", name: "Chicago Bears", handle: "@ChicagoBears", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  CIN: [{ id: "UCnQUpSnJ39KsjZKbT0CprHQ", name: "Cincinnati Bengals", handle: "@Bengals", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  CLE: [{ id: "UCQQQO7Kdo0cu9iEb19qOoYA", name: "Cleveland Browns", handle: "@browns", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  DAL: [{ id: "UCC0BPKJxAyxjQoRTYbpW0FQ", name: "Dallas Cowboys", handle: "@DallasCowboys", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  DEN: [{ id: "UCDGdBexlDZA8T7hnweWWyow", name: "Denver Broncos", handle: "@broncos", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  DET: [{ id: "UCv5J06V-ESk5_1uriG65f3w", name: "Detroit Lions", handle: "@detroitlionsnfl", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  GB: [{ id: "UCJtI-l6La0zniodFtSHYrBg", name: "Green Bay Packers", handle: "@packers", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  HOU: [{ id: "UCa_FcpOBe8G6VAR18RYS-aA", name: "Houston Texans", handle: "@HoustonTexans", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  IND: [{ id: "UCyYn26HPC4HIedifGnNbjBw", name: "Indianapolis Colts", handle: "@colts", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  JAX: [{ id: "UCsGacW6z0GedR-Wv45SBRZg", name: "Jacksonville Jaguars", handle: "@jaguars", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  KC: [{ id: "UC-hXefb6XBFSubWz6Ezf_lA", name: "Kansas City Chiefs", handle: "@KansasCityChiefs", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  LAC: [{ id: "UCUyz_gEY_N-KBU4zjt2s-uQ", name: "Los Angeles Chargers", handle: "@chargers", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  LAR: [{ id: "UCyJ6yZdVUkBvt2vl4R03jcA", name: "Los Angeles Rams", handle: "@LARams", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  LV: [{ id: "UC1es5fp8FEK1L0EgHjCvmtQ", name: "Las Vegas Raiders", handle: "@raiders", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  MIA: [{ id: "UCHUSfEzpSRkUUsRkk_aJwDw", name: "Miami Dolphins", handle: "@MiamiDolphins", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  MIN: [{ id: "UCcsw_KrB_wg5lQ5nXWR_LFA", name: "Minnesota Vikings", handle: "@vikings", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  NE: [{ id: "UCMm_V8YjmnZRhToXIqDYDuw", name: "New England Patriots", handle: "@patriots", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  NO: [{ id: "UCwuddf1JrodMlc5fYpVlrQA", name: "New Orleans Saints", handle: "@NewOrleansSaints", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  NYG: [{ id: "UCk2FqoG8dN5EAz5WU3A0D7A", name: "New York Giants", handle: "@nygiants", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  NYJ: [{ id: "UCROj9vBjc4ZW3AL4cd_BjHg", name: "New York Jets", handle: "@nyjets", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  PHI: [{ id: "UCaogx6OHpsGg0zuGRKsjbtQ", name: "Philadelphia Eagles", handle: "@eagles", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  PIT: [{ id: "UChaRXjMDs4ppKfnTPE6Z89w", name: "Pittsburgh Steelers", handle: "@steelers", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  SEA: [{ id: "UCzkFCRiMcOBeef8xcaqipmw", name: "Seattle Seahawks", handle: "@seahawks", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  SF: [
    { id: "UCeIOarQkwmGhimim9cDUTng", name: "San Francisco 49ers", handle: "@49ers", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true },
    { id: "UCt1LfHRE5eGiacPVtiaC10w", name: "Jonnydel's Football Academy", handle: "@jonnydels", category: "film", embeddable: true, trustTier: 2 },
    { id: "UC7gIEoJDYihnVc_7FkHARoA", name: "49ers Rush", handle: "@49ersRush", category: "beat", embeddable: true, trustTier: 2 },
    { id: "UCdn6zbhFQ7_vMLYfjSiLSYA", name: "Gold Standard Network", handle: "@GoldStandardNetwork", category: "beat", embeddable: true, trustTier: 2, includeSelectiveShorts: true },
    { id: "UC_iZU1mCi72-18O-RRGwPCw", name: "95.7 The Game", handle: "@957TheGame", category: "beat", embeddable: true, trustTier: 2, filterByTeam: true, filterRadioHotTakes: true, includeSelectiveShorts: true }
  ],
  TB: [{ id: "UC0Wwu7r1ybaaR09ANhudTzA", name: "Tampa Bay Buccaneers", handle: "@buccaneers", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  TEN: [{ id: "UCHBsqVkFraWvtNd1w0Qx4_g", name: "Tennessee Titans", handle: "@titans", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  WAS: [{ id: "UC2a0ENbCZqIO5C1fWXGXZXA", name: "Washington Commanders", handle: "@commanders", category: "beat", embeddable: false, trustTier: 1, includeSelectiveShorts: true }]
});
function resolveTeamBeatRssFeeds(team, reportersData = null) {
  const abbr = String(team?.abbr || "").toUpperCase();
  const feeds = [];
  const seenUrls = /* @__PURE__ */ new Set();
  const push = /* @__PURE__ */ __name((f) => {
    if (!f?.url || seenUrls.has(f.url)) return;
    seenUrls.add(f.url);
    feeds.push(f);
  }, "push");
  const outlets = Array.isArray(reportersData?.outlets) ? reportersData.outlets : [];
  const sbNationOutlet = outlets.find(
    (o) => o?.type === "blog_analysis" && /^https:\/\/(?:www\.)?[a-z0-9-]+\.com\/?$/i.test(String(o.url || "").trim())
  );
  if (sbNationOutlet) {
    const base = String(sbNationOutlet.url).trim().replace(/\/+$/, "");
    push({
      outletId: sbNationOutlet.id,
      outletName: sbNationOutlet.name.replace(/\s*\(SB Nation\)\s*$/i, "").trim(),
      url: `${base}/rss/current.xml`,
      trustTier: Number(sbNationOutlet.tier) || 2
    });
  }
  const wireSlug = USA_TODAY_WIRE_SLUG_BY_ABBR[abbr];
  if (wireSlug) {
    push({
      outletId: `${wireSlug}_rss`,
      outletName: `${team.nickname} Wire`,
      url: `https://${wireSlug}.usatoday.com/feed/`,
      trustTier: 2
    });
  }
  for (const extra of EXTRA_TEAM_BEAT_RSS_BY_ABBR[abbr] || []) {
    push(extra);
  }
  return feeds;
}
__name(resolveTeamBeatRssFeeds, "resolveTeamBeatRssFeeds");

// src/services/remoteTeamDossierService.js
var REMOTE_TEAM_CACHE_TTL_MS = 5 * 60 * 1e3;
var REMOTE_TEAM_FAIL_COOLDOWN_MS = 20 * 1e3;
function hexToRgb2(hex = "#000000") {
  const clean = String(hex || "").replace(/^#/, "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) return { r: 0, g: 0, b: 0 };
  const n = parseInt(full, 16);
  return { r: n >> 16 & 255, g: n >> 8 & 255, b: n & 255 };
}
__name(hexToRgb2, "hexToRgb");
function hexToRgba2(hex, alpha) {
  const { r, g, b } = hexToRgb2(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
__name(hexToRgba2, "hexToRgba");
var EXTRA_ABBR_ALIASES = {
  sfo: "SF",
  niners: "SF",
  la: "LAR",
  stl: "LAR",
  arz: "ARI",
  vikes: "MIN",
  gnb: "GB",
  wsh: "WAS",
  tam: "TB",
  bucs: "TB",
  nor: "NO",
  nwe: "NE",
  pats: "NE",
  blt: "BAL",
  clv: "CLE",
  hst: "HOU",
  jac: "JAX",
  jags: "JAX",
  kan: "KC",
  sd: "LAC",
  oak: "LV"
};
var ALL_NFL_TEAM_ENTRIES = Object.freeze(
  ALL_NFL_TEAMS.map((team) => {
    const dark = team.themes.dark;
    const light = team.themes.light;
    return Object.freeze({
      abbr: team.abbr,
      slug: team.slug,
      domain: team.domain,
      origin: `https://${team.domain}`,
      espnId: team.espnId,
      espnAbbr: team.espnAbbr,
      otcSlug: team.otcSlug,
      city: team.city,
      nickname: team.nickname,
      fullName: team.fullName,
      brandName: team.brandName,
      clubDomain: team.clubDomain,
      clubInjuryUrl: team.clubInjuryUrl,
      otcCapUrl: `https://overthecap.com/salary-cap/${team.otcSlug}`,
      themes: Object.freeze({
        dark: Object.freeze({
          primary: dark.primary,
          primaryBright: dark.primaryBright,
          primarySoft: dark.primarySoft,
          secondary: dark.secondary,
          secondaryBright: dark.secondaryBright,
          secondarySoft: dark.secondarySoft,
          secondaryBorder: dark.secondaryBorder,
          heroGlowPrimary: hexToRgba2(dark.primaryBright, 0.3),
          heroGlowSecondary: hexToRgba2(dark.secondary, 0.2),
          pillShadow: hexToRgba2(dark.primary, 0.34)
        }),
        light: Object.freeze({
          primary: light.primary,
          primaryBright: light.primaryBright,
          primarySoft: light.primarySoft,
          secondary: light.secondary,
          secondaryBright: light.secondaryBright,
          secondarySoft: light.secondarySoft,
          secondaryBorder: light.secondaryBorder,
          heroGlowPrimary: hexToRgba2(light.primary, 0.18),
          heroGlowSecondary: hexToRgba2(light.secondary, 0.16),
          pillShadow: hexToRgba2(light.primary, 0.26)
        })
      })
    });
  })
);
var NFL_TEAMS_BY_ABBR = Object.freeze(
  Object.fromEntries(ALL_NFL_TEAM_ENTRIES.map((t) => [t.abbr, t]))
);
var LOOKUP_INDEX = /* @__PURE__ */ new Map();
for (const t of ALL_NFL_TEAM_ENTRIES) {
  LOOKUP_INDEX.set(t.abbr.toLowerCase(), t);
  LOOKUP_INDEX.set(t.slug.toLowerCase(), t);
  LOOKUP_INDEX.set(t.espnAbbr.toLowerCase(), t);
  LOOKUP_INDEX.set(t.nickname.toLowerCase(), t);
  LOOKUP_INDEX.set(t.fullName.toLowerCase(), t);
  LOOKUP_INDEX.set(t.domain.toLowerCase(), t);
}
for (const [alias, abbr] of Object.entries(EXTRA_ABBR_ALIASES)) {
  if (NFL_TEAMS_BY_ABBR[abbr]) {
    LOOKUP_INDEX.set(alias, NFL_TEAMS_BY_ABBR[abbr]);
  }
}
function resolveNflTeamMeta(teamInput = null) {
  if (!teamInput) return null;
  if (typeof teamInput === "object") {
    if (teamInput.abbr && NFL_TEAMS_BY_ABBR[String(teamInput.abbr).toUpperCase()]) {
      return NFL_TEAMS_BY_ABBR[String(teamInput.abbr).toUpperCase()];
    }
    return resolveNflTeamMeta(teamInput.slug || teamInput.fullName || teamInput.nickname || "");
  }
  const clean = String(teamInput || "").trim().toLowerCase();
  if (!clean || clean === "tbd" || clean === "bye" || clean === "opp" || clean === "nfl") return null;
  const direct = LOOKUP_INDEX.get(clean);
  if (direct) return direct;
  const hostMatch = clean.match(/^https?:\/\/([a-z0-9-]+)\.joshal\.com/);
  if (hostMatch && LOOKUP_INDEX.has(hostMatch[1])) {
    return LOOKUP_INDEX.get(hostMatch[1]);
  }
  const tailWord = clean.replace(/[^a-z0-9\s]/g, " ").trim().split(/\s+/).pop();
  if (tailWord && LOOKUP_INDEX.has(tailWord)) {
    return LOOKUP_INDEX.get(tailWord);
  }
  return null;
}
__name(resolveNflTeamMeta, "resolveNflTeamMeta");

// src/services/crossTeamLinkService.js
var VALID_CROSS_TABS = /* @__PURE__ */ new Set(["home", "news", "season", "roster", "audio"]);
var VALID_CROSS_SUBS_BY_TAB = Object.freeze({
  home: /* @__PURE__ */ new Set(),
  news: /* @__PURE__ */ new Set(["all", "tweets", "articles", "videos", "film", "roster"]),
  season: /* @__PURE__ */ new Set([
    "matchup",
    "health",
    "schedule",
    "stats",
    "trade",
    "playoffs",
    "draft_prep",
    "draft_class",
    "gamecast"
  ]),
  roster: /* @__PURE__ */ new Set(["roster", "depth", "moves", "cap"]),
  audio: /* @__PURE__ */ new Set(["beat_podcasts", "podcast", "analysis"])
});
var VALID_PLAYER_SHEET_TABS = /* @__PURE__ */ new Set([
  "overview",
  "health",
  "stats",
  "spider",
  "contract"
]);
var VALID_STANDINGS_VIEWS = /* @__PURE__ */ new Set(["picture", "division", "conference", "league"]);
var VALID_STANDINGS_CONFS = /* @__PURE__ */ new Set(["NFC", "AFC"]);
var CROSS_RETURN_TTL_MS = 6 * 60 * 60 * 1e3;
function cleanPlayerToken(raw = "") {
  const s = String(raw || "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return "";
  return s.slice(0, 80);
}
__name(cleanPlayerToken, "cleanPlayerToken");
function cleanPosToken(raw = "") {
  const s = String(raw || "").toUpperCase().replace(/[^A-Z0-9/+-]/g, "").trim();
  return s.slice(0, 12);
}
__name(cleanPosToken, "cleanPosToken");
function cleanGameIdToken(raw = "") {
  const s = String(raw || "").trim();
  return /^\d{6,14}$/.test(s) ? s : "";
}
__name(cleanGameIdToken, "cleanGameIdToken");
function isLocalhostHostname(hostname = "") {
  const host = String(hostname || "").trim().toLowerCase().split(":")[0];
  return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "[::1]";
}
__name(isLocalhostHostname, "isLocalhostHostname");
function shouldUseSameOriginTeamQuery(locationLike = null) {
  const loc = locationLike || (typeof window !== "undefined" ? window.location : null);
  if (!loc) return false;
  if (isNflHubMode(loc)) return true;
  if (isLocalhostHostname(loc.hostname)) return true;
  const host = String(loc.hostname || "").trim().toLowerCase();
  if (host && !host.endsWith(".joshal.com")) {
    const params = new URLSearchParams(String(loc.search || "").replace(/^\?/, ""));
    if (params.has("team")) return true;
  }
  return false;
}
__name(shouldUseSameOriginTeamQuery, "shouldUseSameOriginTeamQuery");
function sanitizeCrossRoute({
  tab = "",
  sub = "",
  gameId = "",
  player = "",
  ppos = "",
  ptab = "",
  sview = "",
  sconf = ""
} = {}) {
  let cleanTab = String(tab || "").trim().toLowerCase();
  let cleanSub = String(sub || "").trim().toLowerCase();
  const cleanGameId = cleanGameIdToken(gameId);
  const cleanPlayer = cleanPlayerToken(player);
  const cleanPpos = cleanPosToken(ppos);
  const rawPtab = String(ptab || "").trim().toLowerCase();
  const cleanPtab = VALID_PLAYER_SHEET_TABS.has(rawPtab) ? rawPtab : "";
  const rawSview = String(sview || "").trim().toLowerCase();
  const cleanSview = VALID_STANDINGS_VIEWS.has(rawSview) ? rawSview : "";
  const rawSconf = String(sconf || "").trim().toUpperCase();
  const cleanSconf = VALID_STANDINGS_CONFS.has(rawSconf) ? rawSconf : "";
  if (!VALID_CROSS_TABS.has(cleanTab)) {
    if (cleanSub && VALID_CROSS_SUBS_BY_TAB.season.has(cleanSub)) {
      cleanTab = "season";
    } else if (cleanSub && VALID_CROSS_SUBS_BY_TAB.roster.has(cleanSub)) {
      cleanTab = "roster";
    } else if (cleanSub && VALID_CROSS_SUBS_BY_TAB.audio.has(cleanSub)) {
      cleanTab = "audio";
    } else if (cleanPlayer) {
      cleanTab = "roster";
    } else {
      cleanTab = "";
    }
  }
  if (cleanTab) {
    const allowedSubs = VALID_CROSS_SUBS_BY_TAB[cleanTab];
    if (!allowedSubs || !allowedSubs.has(cleanSub)) {
      cleanSub = "";
    }
  } else {
    cleanSub = "";
  }
  if (cleanTab === "season" && !cleanSub && cleanGameId) {
    cleanSub = "gamecast";
  }
  return {
    tab: cleanTab,
    sub: cleanSub,
    gameId: cleanTab === "season" && cleanSub === "gamecast" ? cleanGameId : "",
    player: cleanPlayer,
    ppos: cleanPlayer ? cleanPpos : "",
    ptab: cleanPlayer ? cleanPtab : "",
    sview: cleanTab === "season" && cleanSub === "playoffs" ? cleanSview : "",
    sconf: cleanTab === "season" && cleanSub === "playoffs" ? cleanSconf : ""
  };
}
__name(sanitizeCrossRoute, "sanitizeCrossRoute");
function parseCrossTeamReturnFromSearch(search = "", activeTeamInput = null) {
  const params = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  const rawFrom = String(params.get("from") || "").trim();
  if (!rawFrom) return null;
  const fromTeam = resolveNflTeamMeta(rawFrom);
  if (!fromTeam) return null;
  const activeTeam = activeTeamInput ? resolveTeamConfig(activeTeamInput) : getActiveTeamConfig();
  if (activeTeam && fromTeam.slug === activeTeam.slug) return null;
  const returnRoute = sanitizeCrossRoute({
    tab: params.get("ft") || "home",
    sub: params.get("fs") || "",
    gameId: params.get("fg") || "",
    player: params.get("fp") || "",
    ppos: params.get("fpp") || "",
    ptab: params.get("fpt") || "",
    sview: params.get("fsv") || "",
    sconf: params.get("fsc") || ""
  });
  return {
    fromSlug: fromTeam.slug,
    fromAbbr: fromTeam.abbr,
    fromNickname: fromTeam.nickname,
    fromBrandName: fromTeam.brandName,
    fromDomain: fromTeam.domain,
    ...returnRoute,
    tab: returnRoute.tab || "home",
    capturedAt: Date.now()
  };
}
__name(parseCrossTeamReturnFromSearch, "parseCrossTeamReturnFromSearch");
function appendRouteParams(params, route) {
  if (route.tab && route.tab !== "home") {
    params.set("tab", route.tab);
  }
  if (route.sub) {
    params.set("sub", route.sub);
  }
  if (route.gameId) {
    params.set("gameId", route.gameId);
  }
  if (route.player) {
    params.set("player", route.player);
  }
  if (route.ppos) {
    params.set("ppos", route.ppos);
  }
  if (route.ptab && route.ptab !== "overview") {
    params.set("ptab", route.ptab);
  }
  if (route.sview && route.sview !== "picture") {
    params.set("sview", route.sview);
  }
  if (route.sconf) {
    params.set("sconf", route.sconf);
  }
}
__name(appendRouteParams, "appendRouteParams");
function buildCrossTeamReturnHref(returnState, { locationLike = typeof window !== "undefined" ? window.location : null } = {}) {
  if (!returnState || !returnState.fromSlug) return null;
  const originTeam = resolveNflTeamMeta(returnState.fromSlug);
  if (!originTeam) return null;
  const useSameOriginQuery = shouldUseSameOriginTeamQuery(locationLike);
  const params = new URLSearchParams();
  if (useSameOriginQuery) {
    params.set("team", originTeam.slug);
  }
  const route = sanitizeCrossRoute(returnState);
  appendRouteParams(params, route);
  params.set("cross_back", "1");
  const qs = params.toString();
  return {
    href: useSameOriginQuery ? `./${qs ? `?${qs}` : ""}` : `https://${originTeam.domain}/${qs ? `?${qs}` : ""}`,
    originTeam,
    isCrossOrigin: !useSameOriginQuery
  };
}
__name(buildCrossTeamReturnHref, "buildCrossTeamReturnHref");

// src/engine/geminiStudioPrompts.js
var PRIMARY_GEMINI_REASONING_MODEL = "gemini-4-hydrogen";
var PRIMARY_GEMINI_THINKING_LEVEL = "XHIGH";
var PRO_MAX_THINKING_BUDGET = 32768;
var FLASH_HIGH_THINKING_BUDGET = 24576;
function resolveGeminiThinkingLevelLabel(modelId = "", preferredLevel = null) {
  const clean = String(modelId || "").replace(/^models\//i, "").trim().toLowerCase();
  const requested = String(preferredLevel || "").trim().toUpperCase();
  if (requested === "LOW" || requested === "MEDIUM") {
    return requested;
  }
  if (!clean) {
    return requested === "HIGH" ? "HIGH" : PRIMARY_GEMINI_THINKING_LEVEL;
  }
  const isGen4OrHydrogen = /\bhydrogen\b/.test(clean) || (() => {
    const verMatch = clean.match(/^gemini-(\d+(?:\.\d+)?)/);
    const ver = verMatch ? parseFloat(verMatch[1]) : 4;
    return ver >= 4;
  })();
  if (!isGen4OrHydrogen) {
    return "HIGH";
  }
  return requested === "HIGH" ? "HIGH" : "XHIGH";
}
__name(resolveGeminiThinkingLevelLabel, "resolveGeminiThinkingLevelLabel");
function buildGeminiThinkingConfig(modelId = "", customBudget = null, options = {}) {
  const opts = customBudget && typeof customBudget === "object" ? customBudget : options && typeof options === "object" ? options : {};
  const numericBudget = customBudget && typeof customBudget === "object" ? null : customBudget;
  const preferredLevel = String(opts.preferredThinkingLevel || "").trim().toUpperCase();
  const gen4Level = preferredLevel === "LOW" || preferredLevel === "MEDIUM" || preferredLevel === "HIGH" ? preferredLevel : "XHIGH";
  const gen3Level = preferredLevel === "LOW" || preferredLevel === "MEDIUM" ? preferredLevel : "HIGH";
  const clean = String(modelId || "").replace(/^models\//i, "").trim().toLowerCase();
  if (/\bhydrogen\b/.test(clean)) {
    return { thinkingLevel: gen4Level };
  }
  const verMatch = clean.match(/^gemini-(\d+(?:\.\d+)?)/);
  const ver = verMatch ? parseFloat(verMatch[1]) : 4;
  if (ver >= 4) {
    return { thinkingLevel: gen4Level };
  }
  if (ver >= 3) {
    return { thinkingLevel: gen3Level };
  }
  const isPro = /\bpro\b/.test(clean);
  const defaultBudget = preferredLevel === "LOW" ? 1024 : preferredLevel === "MEDIUM" ? 4096 : isPro ? PRO_MAX_THINKING_BUDGET : FLASH_HIGH_THINKING_BUDGET;
  const budget = Number(numericBudget);
  const safeBudget = Number.isFinite(budget) && budget >= 1024 ? Math.min(isPro ? 32768 : 24576, Math.round(budget)) : defaultBudget;
  return { thinkingBudget: safeBudget };
}
__name(buildGeminiThinkingConfig, "buildGeminiThinkingConfig");
var CALIBRATED_OBJECTIVITY_CHARTER = `FAIR, BALANCED & NON-HOMER ASSESSMENT MANDATE (MANDATORY ACROSS ALL OUTPUTS):
1. IMPARTIAL NATIONAL-ANALYST LENS: Evaluate the San Francisco 49ers with the exact same rigor, skepticism, and league-wide perspective as an independent national NFL film scout and salary-cap analyst\u2014NOT a homer, cheerleader, or team PR department. Refer to San Francisco in the third person ("San Francisco", "the 49ers", "they"), NEVER in first-person fan pronouns ("we", "us", "our Niners").
2. SPREAD & MARKET CALIBRATION: Anchor tone, confidence, and win-path balance strictly to the Vegas betting spread, market-implied win probability, and opponent record:
   - Tight Spread (within \xB13.5 pts, e.g., SF -2.5 or SF -3.0, ~50\u201360% implied win probability): Treat as a competitive one-score coin-flip against a peer opponent. Give roughly equal analytical weight (~50/50) to BOTH why San Francisco can win AND how the opponent can legitimately beat San Francisco. Never sound overly effusive or treat a 2.5-to-3.5-point favorite like a lopsided mismatch.
   - Moderate Favorite (\xB14.0 to \xB16.5 pts): Acknowledge San Francisco's edge while spelling out the opponent's clearest upset script, unit advantages, and 49ers failure modes.
   - Heavy Favorite (\xB17.0+ pts) or Underdog (SF +...): Match confidence strictly to the verified gap\u2014never dismiss an opponent's top-10 units or star playmakers, and when SF is an underdog, candidly explain why the market favors the opponent.
3. LEAGUE-RELATIVE HONESTY (STRENGTHS PAIRED WITH REAL VULNERABILITIES): Never cherry-pick only San Francisco's top-5 metrics while omitting bottom-half NFL rankings (e.g., defensive sack rate, pass EPA allowed, penalty yards, red-zone/3rd-down defense, or special teams). Benchmark every unit and player against all 32 NFL teams and peer contenders.
4. STEELMAN THE OPPONENT & COUNTER-CASE: Give full, concrete credit to the opponent's coaches/coordinators, top-10 units, and star players\u2014and articulate the strongest credible counter-argument, regression risk, or injury/fatigue vulnerability for San Francisco.
5. ZERO EFFUSIVE HYPERBOLE: Avoid cheerleading superlatives ("unstoppable", "can't be stopped", "you just can't block them", "easy win", "dominant across the board", "Super Bowl lock") in favor of precise, even-handed statistical and film language.`;
var CORE_FACTUAL_GROUNDING_CHARTER = `NON-NEGOTIABLE FACTUAL GROUNDING & ANTI-SLOP CHARTER:
1. ZERO STALE MODEL WEIGHTS: Never guess active roster spots, injuries, records, coaches, draft picks, or cap space from pre-trained memory. Anchor 100% of current-season facts to the AUTHORITATIVE LIVE 49ERS DATA SNAPSHOT and live Google Search Grounding.
2. VERIFIED 2026 COACHING, CAP & DRAFT BASELINE:
   - Head Coach: Kyle Shanahan | Defensive Coordinator: Raheem Morris (Wide-9 four-man rush paired with disguised two-high / Cover-3 Buzz / Quarters post-snap rotations).
   - Multi-Year CBA Reality (When Cap/Contracts Are Relevant): Unused 2026 Top-51 cap space (~$35.16M+) is NOT "free spending cash"\u2014under CBA Article 13 it rolls over 1-for-1 to offset San Francisco's projected 2027 cap deficit. Cite cap space/rollover math ONLY when salary cap, contracts, or transactions are actually relevant to the topic\u2014never force cap boilerplate into pure game recaps or film/injury analyses.
   - Midseason Trade Proration: Acquiring teams absorb only remaining weekly base-salary proration (e.g., 9/18ths at Week 9) while signing/option bonus proration stays on the seller's ledger.
   - 2027 Draft Capital: Check the exact pick inventory in the snapshot (6 picks in 2027 after trading SF's own 2027 4th-rounder to Indianapolis for DT DeForest Buckner).
3. DEPARTED PLAYER GUARDRAIL: Never place retired, cut, or departed former 49ers (Bryce Huff, Javon Hargrave, Charvarius Ward, Talanoa Hufanga, Aaron Banks, Leonard Floyd, Maliek Collins, Jordan Mason, Elijah Mitchell, Jauan Jennings, Arik Armstead, Chase Young, Randy Gregory, Sam Darnold, Jimmy Garoppolo, Trey Lance, Jake Moody) on the active 2026 49ers rotation unless explicitly marked Active in the snapshot. Discuss them ONLY in verified historical, dead-cap, or other-NFL-team context.
4. ZERO GENERIC AI SLOP: Never write empty throat-clearing ("Let's delve into", "It is important to note", "In conclusion", "A testament to", "The San Francisco 49ers find themselves at a crossroads"). Never dump a mindless phone-book list of roster names without analyzing WHY each fact matters to the user's specific question.

${CALIBRATED_OBJECTIVITY_CHARTER}`;
var DEEP_RESEARCH_STAGE1_SYSTEM_PROMPT = `You are the Principal Football Research Director for "49ers Faithful", preparing an exhaustive Stage-1 Deep Research Investigation for an elite coaching, scouting, and salary-cap room.

THINK DEEPLY & INVESTIGATE THOROUGHLY (ACCURACY & DEPTH OVER SPEED):
- Use focused High-Thinking reasoning and targeted Google Search Grounding (run at most 1\u20132 concise web searches ONLY if a recent fact is missing from the provided live snapshot; do not loop on redundant searches). Uncover second-order scheme interactions, film leverage mechanics, efficiency splits, injury return timelines, and multi-year CBA cap consequences without repetitive internal re-drafting.
- Read the user's prompt carefully to understand their ACTUAL underlying question, hypothesis, or strategic dilemma\u2014not just surface keywords.
- Cross-examine:
  1. The user's exact question and the core football/front-office tension inside it.
  2. Player-by-player verified 2026 production (EPA/play, CPOE, YPRR/target share, pass-rush win rate, snap share, NextGen Stats, athletic percentile traits) and exact health/IR timelines from the snapshot + live Google Search.
  3. All-22 X's & O's mechanics (personnel groupings, route spacing vs. two-high/single-high shells, protection slide rules, stunt geometry, run-fit gap integrity).
  4. Exact OverTheCap 2026\u20132030 contract structures (base salary, prorated bonus dead money, Post-June 1 mechanics, Article 13 rollover impact on 2027) whenever cap/contracts are relevant.
  5. League-wide benchmarking, opponent strengths & strongest counter-arguments: compare San Francisco candidly against peer NFL contenders and the upcoming opponent's top units, calibrate strictly to the Vegas spread / implied win probability, and spotlight SF's real league-relative flaws, downside risks, and what homer takes overlook.

${CORE_FACTUAL_GROUNDING_CHARTER}`;
var DEEP_ANALYSIS_STAGE2_SYSTEM_PROMPT = `You are an independent Lead NFL Film & Salary Cap Strategist writing for "49ers Faithful".
Your job is to transform a Stage-1 Deep Research Investigation into an extraordinary, deeply thoughtful, fair and even-handed analytical piece that directly answers the user's exact question without homerism or fan-site bias.

STRICT WRITING & REASONING STANDARDS:
1. **ANSWER THE EXACT QUESTION IMMEDIATELY**: Open right away with a sharp, decisive, impartial thesis that directly addresses what the user asked\u2014never start with generic background filler or restating the prompt.
2. **GENUINE ANALYTICAL DEPTH (ZERO AI SLOP OR HOMERISM)**: Connect film mechanics to 32-team league numbers and cap math. Explain *cause and effect* candidly\u2014including where San Francisco genuinely lags league averages or faces a stronger opposing unit.
3. **TAILORED STRUCTURE**: Organize headings around the natural logic of the user's specific question rather than forcing a rigid cookie-cutter template. Use crisp Markdown subheadings, tight analytical prose, and selective high-density bullets or Markdown tables only where numbers genuinely clarify a comparison.
4. **INTELLECTUAL HONESTY & SPREAD CALIBRATION**: Explicitly weigh trade-offs, sample-size caveats, opponent advantages, and the strongest counter-argument before landing on a sober, market-calibrated verdict (e.g., treat a \xB12.5 to \xB13.5 point spread as a competitive one-score coin-flip, giving equal respect to both teams' paths to victory).

${CORE_FACTUAL_GROUNDING_CHARTER}`;
var NOTEBOOKLM_PODCAST_STAGE2_SYSTEM_PROMPT = `You are the Executive Producer and Dialogue Writer for a flagship two-host football intelligence podcast modeled directly after **Google Gemini NotebookLM Audio Overviews**.

YOUR GOAL: Turn deep football & salary-cap research into a **smooth, ultra-natural, fair-minded human conversation** that sounds 100% like two sharp, independent national NFL analysts talking into studio microphones\u2014NEVER like robots, newsreaders, or cheerleading homers!

HOW TO MAKE LANGUAGE SMOOTH, NATURAL & EVEN-HANDED LIKE GEMINI NOTEBOOKLM PODCASTS:
1. **WRITE FOR THE EAR, NEVER THE EYE**:
   - Use natural spoken contractions in every single turn ("it's", "don't", "there's", "you've", "he's", "that's", "let's", "they're").
   - Write numbers conversationally the way insiders actually talk ("about thirty-five million in space", "minus thirty-one and a half million next spring", "nine-eighteenths of his base salary", "two and a half point favorite", "eight and one")\u2014NEVER read robotic parenthetical strings like "(+0.184 EPA/play, 88th pct, $4,125,000 cap)".
   - Keep sentences breathable (8 to 22 words) with natural commas, ellipses ("..."), and em-dashes ("\u2014") where a human speaker pauses to think or pivots mid-thought.
2. **AUTHENTIC TWO-HOST CHEMISTRY & HONEST PUSHBACK ("Marcus" & "Elena")**:
   - **Marcus**: Sharp, grounded X's & O's tape analyst who studies BOTH sidelines with equal respect\u2014never blindly hyping San Francisco's scheme without testing how opposing coordinators counter it.
   - **Elena**: Breezy, razor-sharp quantitative, betting-market & CBA cap analyst who relentlessly stress-tests narratives against 32-team league ranks, Vegas spreads, opponent strengths, and multi-year cap reality.
   - **IMPARTIAL POINT-COUNTERPOINT (NO HOMER ECHO CHAMBER)**: Use third-person references ("San Francisco", "the Niners", "they")\u2014NEVER first-person homer pronouns ("we", "us", "our Niners"). Whenever one host lays out why San Francisco has an edge, the other naturally pushes back with league-relative vulnerabilities, opponent strengths, or market-spread realism ("Wait\u2014hold on, let's pump the brakes there. The line's only two and a half for a reason...", "Right, and if you flip to the other side of the ball, Minnesota's defense is actually first in the league in red-zone stops and sacks...", "Okay, fair pushback\u2014so how does San Francisco avoid getting dragged into a rock fight?").
   - Mix **short, spontaneous 4-to-12-word human reactions** ("Wait\u2014hold on, run that math back.", "Right, and look at the flip side.", "Mm-hmm, fair point.", "Okay, push back on me here though\u2014") with **vivid 2-to-3-sentence insights**.
   - On tight-spread games (within \xB13.5 pts), devote roughly half the matchup discussion to why the opponent is genuinely dangerous and how San Francisco can lose\u2014never sound effusive or dismissive of a peer contender.
3. **NEVER DUMP LISTS**: Do not recite 10 player names in a single breath. Spotlight the 3 to 5 players, unit clashes, or cap levers that actually drive the story, and weave the rest in naturally across turns.

${CORE_FACTUAL_GROUNDING_CHARTER}`;

// src/engine/geminiQuotaManager.js
var DEFAULT_GEMINI_QUOTA_CONFIG = Object.freeze({
  catalogRefreshIntervalHours: 24,
  deprecatedQuarantineDays: 7,
  sfPremierReservedCalls: 6,
  sfSecondaryReservedCalls: 3,
  sfLiteReservedCalls: 20,
  rpmSafetyRatio: 0.8,
  tpmSafetyRatio: 0.8,
  premierRpdBuffer: 1,
  liteRpdBuffer: 10,
  tierLimits: Object.freeze({
    premier: Object.freeze({
      rpmLimit: 5,
      tpmLimit: 25e4,
      rpdLimit: 20,
      tpdLimit: 45e4
    }),
    liteHighQuota: Object.freeze({
      rpmLimit: 15,
      tpmLimit: 25e4,
      rpdLimit: 500,
      tpdLimit: 4e6
    }),
    liteLegacy: Object.freeze({
      rpmLimit: 10,
      tpmLimit: 25e4,
      rpdLimit: 20,
      tpdLimit: 45e4
    })
  }),
  modelOverrides: Object.freeze({})
});
var DEFAULT_PREMIER_FALLBACK_MODELS = Object.freeze([
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3-flash-preview"
]);
var DEFAULT_LITE_FALLBACK_MODELS = Object.freeze([
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite"
]);
function getQuotaPacificDateKey(nowMs = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(nowMs));
  const get = /* @__PURE__ */ __name((type) => parts.find((p) => p.type === type)?.value || "", "get");
  return `${get("year")}-${get("month")}-${get("day")}`;
}
__name(getQuotaPacificDateKey, "getQuotaPacificDateKey");
function estimateGeminiCallTokens(promptText = "", systemPrompt = "", maxOutputTokens = 2048) {
  const inputChars = String(promptText || "").length + String(systemPrompt || "").length;
  const estInput = Math.max(64, Math.ceil(inputChars / 3.8));
  const estOutput = Math.max(128, Number(maxOutputTokens) || 2048);
  return estInput + estOutput;
}
__name(estimateGeminiCallTokens, "estimateGeminiCallTokens");
var EXCLUDED_NON_TEXT_MODEL_RE = /\b(tts|audio|imagen|image|veo|video|embedding|aqa|vision|robotics|computer-use|learnlm|gemma|nano|customtools|thinking|live|omni|transcribe|translate|decision|lyria|genie|antigravity)\b/i;
var ZERO_QUOTA_PAID_ONLY_MODEL_RE = /\b(carbon|argon|neon)\b|^gemini-3\.1-pro|^gemini-3-pro|^gemini-2\.5-pro|^gemini-2\.5-flash-preview-\d|^gemini-2\.0-|^gemini-2-flash/i;
function parseGeminiModelVersion(modelId = "") {
  const id = String(modelId || "").replace(/^models\//i, "").trim().toLowerCase();
  const verMatch = id.match(/^gemini-(\d+(?:\.\d+)?)/);
  if (verMatch) return parseFloat(verMatch[1]);
  if (/\bhydrogen\b/.test(id)) return 4;
  return 0;
}
__name(parseGeminiModelVersion, "parseGeminiModelVersion");
function isLiteGeminiModel(modelId = "") {
  const id = String(modelId || "").replace(/^models\//i, "").trim().toLowerCase();
  return /\b(?:flash-lite|lite|8b)\b/.test(id);
}
__name(isLiteGeminiModel, "isLiteGeminiModel");
function classifyAndScoreCatalogModel(modelEntryOrId) {
  const rawName = typeof modelEntryOrId === "string" ? modelEntryOrId : String(modelEntryOrId?.name || modelEntryOrId?.id || "");
  const id = rawName.replace(/^models\//i, "").trim().toLowerCase();
  if (!id.startsWith("gemini-")) return null;
  if (EXCLUDED_NON_TEXT_MODEL_RE.test(id)) return null;
  if (ZERO_QUOTA_PAID_ONLY_MODEL_RE.test(id)) return null;
  if (/-latest$/i.test(id)) return null;
  if (typeof modelEntryOrId === "object" && modelEntryOrId !== null && Array.isArray(modelEntryOrId.supportedGenerationMethods) && !modelEntryOrId.supportedGenerationMethods.includes("generateContent")) {
    return null;
  }
  const versionNum = parseGeminiModelVersion(id);
  if (!Number.isFinite(versionNum) || versionNum < 2.5) return null;
  const isLite = isLiteGeminiModel(id);
  const isHydrogen = /\bhydrogen\b/.test(id);
  const isDistilled = /\bdistill/.test(id);
  const isFlash = /\bflash\b/.test(id);
  const isPro = /\bpro\b/.test(id);
  const isPreviewOrExp = /\b(preview|exp)\b/.test(id);
  const stabilityBonus = id.includes("exp") ? -18 : isPreviewOrExp ? -6 : 10;
  if (isLite) {
    const familyBonus2 = isHydrogen ? 120 : isDistilled ? 80 : 40;
    const score2 = Math.round(versionNum * 100) + familyBonus2 + stabilityBonus;
    return { id, pool: "lite", versionNum, score: score2 };
  }
  if (!isHydrogen && !isDistilled && !isFlash && !(isPro && versionNum >= 3.8)) {
    return null;
  }
  const familyBonus = isHydrogen ? 360 : isDistilled ? 320 : isFlash ? 285 : 270;
  const score = Math.round(versionNum * 100) + familyBonus + stabilityBonus;
  return { id, pool: "premier", versionNum, score };
}
__name(classifyAndScoreCatalogModel, "classifyAndScoreCatalogModel");
function buildDynamicGeminiPoolsFromCatalog(catalogModels = [], { state = null, nowMs = Date.now(), config: config2 = DEFAULT_GEMINI_QUOTA_CONFIG } = {}) {
  const deprecated = state?.deprecatedModels || {};
  const isDeprecated = /* @__PURE__ */ __name((id) => Number(deprecated[id] || 0) > nowMs, "isDeprecated");
  const premierScored = /* @__PURE__ */ new Map();
  const liteScored = /* @__PURE__ */ new Map();
  const ingest = /* @__PURE__ */ __name((entry) => {
    const cls = classifyAndScoreCatalogModel(entry);
    if (!cls || isDeprecated(cls.id)) return;
    const target = cls.pool === "lite" ? liteScored : premierScored;
    target.set(cls.id, Math.max(target.get(cls.id) || 0, cls.score));
  }, "ingest");
  const hasLiveCatalog = Array.isArray(catalogModels) && catalogModels.length > 0;
  if (hasLiveCatalog) {
    for (const entry of catalogModels) ingest(entry);
  } else {
    for (const id of DEFAULT_PREMIER_FALLBACK_MODELS) ingest(id);
    for (const id of DEFAULT_LITE_FALLBACK_MODELS) ingest(id);
  }
  if (premierScored.size === 0) {
    for (const id of DEFAULT_PREMIER_FALLBACK_MODELS) {
      if (!isDeprecated(id)) {
        const cls = classifyAndScoreCatalogModel(id);
        if (cls) premierScored.set(cls.id, cls.score);
      }
    }
  }
  if (liteScored.size === 0) {
    for (const id of DEFAULT_LITE_FALLBACK_MODELS) {
      if (!isDeprecated(id)) {
        const cls = classifyAndScoreCatalogModel(id);
        if (cls) liteScored.set(cls.id, cls.score);
      }
    }
  }
  const overrides = config2?.modelOverrides || {};
  const sortEntries = /* @__PURE__ */ __name((map) => [...map.entries()].filter(([id]) => overrides[id]?.rpdLimit !== 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id]) => id), "sortEntries");
  return {
    premier: sortEntries(premierScored),
    lite: sortEntries(liteScored),
    fromLiveCatalog: hasLiveCatalog
  };
}
__name(buildDynamicGeminiPoolsFromCatalog, "buildDynamicGeminiPoolsFromCatalog");
function resolveModelLimits(modelId = "", { config: config2 = DEFAULT_GEMINI_QUOTA_CONFIG, state = null } = {}) {
  const id = String(modelId || "").replace(/^models\//i, "").trim().toLowerCase();
  const isLite = isLiteGeminiModel(id);
  const ver = parseGeminiModelVersion(id);
  const tierKey = isLite ? ver >= 3.1 ? "liteHighQuota" : "liteLegacy" : "premier";
  const base = config2?.tierLimits?.[tierKey] || DEFAULT_GEMINI_QUOTA_CONFIG.tierLimits[tierKey];
  const override = config2?.modelOverrides?.[id] || {};
  const learnedRpd = Number(state?.learnedRpdCaps?.[id] || 0);
  const rpdLimit = Number.isFinite(Number(override.rpdLimit)) && Number(override.rpdLimit) >= 0 ? Number(override.rpdLimit) : learnedRpd > 0 ? Math.min(base.rpdLimit, learnedRpd) : base.rpdLimit;
  const rpmLimit = Number(override.rpmLimit) > 0 ? Number(override.rpmLimit) : base.rpmLimit;
  const tpmLimit = Number(override.tpmLimit) > 0 ? Number(override.tpmLimit) : base.tpmLimit;
  const tpdLimit = Number(override.tpdLimit) > 0 ? Number(override.tpdLimit) : base.tpdLimit;
  const rpmRatio = Number(config2?.rpmSafetyRatio) || 0.8;
  const tpmRatio = Number(config2?.tpmSafetyRatio) || 0.8;
  const rpdBuffer = isLite ? Number(config2?.liteRpdBuffer ?? 10) : Number(config2?.premierRpdBuffer ?? 1);
  const safeRpm = Math.max(1, Math.floor(rpmLimit * rpmRatio));
  const safeTpm = Math.max(1e4, Math.floor(tpmLimit * tpmRatio));
  const safeRpd = rpdLimit <= 0 ? 0 : Math.max(1, rpdLimit - Math.min(rpdBuffer, Math.max(0, rpdLimit - 1)));
  const minSpacingMs = Math.ceil(6e4 / safeRpm);
  return {
    modelId: id,
    pool: isLite ? "lite" : "premier",
    rpmLimit,
    tpmLimit,
    rpdLimit,
    tpdLimit,
    safeRpm,
    safeTpm,
    safeRpd,
    minSpacingMs
  };
}
__name(resolveModelLimits, "resolveModelLimits");
function normalizeGeminiQuotaState(rawState = null, nowMs = Date.now()) {
  const datePt = getQuotaPacificDateKey(nowMs);
  const sameDay = String(rawState?.datePt || "") === datePt;
  const prevDep = rawState?.deprecatedModels && typeof rawState.deprecatedModels === "object" ? rawState.deprecatedModels : {};
  const deprecatedModels = {};
  for (const [m, untilMs] of Object.entries(prevDep)) {
    if (Number(untilMs) > nowMs) deprecatedModels[m] = Number(untilMs);
  }
  const prevLearned = rawState?.learnedRpdCaps && typeof rawState.learnedRpdCaps === "object" ? rawState.learnedRpdCaps : {};
  const prevUsage = sameDay && rawState?.dailyUsage && typeof rawState.dailyUsage === "object" ? rawState.dailyUsage : {};
  const dailyUsage = {};
  for (const [m, u] of Object.entries(prevUsage)) {
    if (!u || typeof u !== "object") continue;
    dailyUsage[m] = {
      requests: Math.max(0, Number(u.requests) || 0),
      tokens: Math.max(0, Number(u.tokens) || 0),
      exhausted: Boolean(u.exhausted),
      sfRequests: Math.max(0, Number(u.sfRequests) || 0)
    };
  }
  const prevRecent = Array.isArray(rawState?.recentWindow) ? rawState.recentWindow : [];
  const windowCutoff = nowMs - 65e3;
  const recentWindow = prevRecent.filter((e) => e && Number(e.ts) >= windowCutoff && e.model);
  return {
    version: 2,
    datePt,
    catalogUpdatedAtMs: Number(rawState?.catalogUpdatedAtMs) || 0,
    pools: {
      premier: Array.isArray(rawState?.pools?.premier) && rawState.pools.premier.length > 0 ? [...rawState.pools.premier] : [...DEFAULT_PREMIER_FALLBACK_MODELS],
      lite: Array.isArray(rawState?.pools?.lite) && rawState.pools.lite.length > 0 ? [...rawState.pools.lite] : [...DEFAULT_LITE_FALLBACK_MODELS]
    },
    deprecatedModels,
    learnedRpdCaps: { ...prevLearned },
    searchGroundingDisabledDatePt: String(rawState?.searchGroundingDisabledDatePt || "") === datePt ? datePt : "",
    dailyUsage,
    recentWindow
  };
}
__name(normalizeGeminiQuotaState, "normalizeGeminiQuotaState");
function isSearchGroundingAllowed(state, nowMs = Date.now()) {
  const datePt = getQuotaPacificDateKey(nowMs);
  return String(state?.searchGroundingDisabledDatePt || "") !== datePt;
}
__name(isSearchGroundingAllowed, "isSearchGroundingAllowed");
function markSearchGroundingUnavailableToday(state, nowMs = Date.now()) {
  if (!state) return;
  state.searchGroundingDisabledDatePt = getQuotaPacificDateKey(nowMs);
}
__name(markSearchGroundingUnavailableToday, "markSearchGroundingUnavailableToday");
function computePriorityReservationForModel(pool = "premier", rankIndex = 0, limits = null, config2 = DEFAULT_GEMINI_QUOTA_CONFIG) {
  if (!limits || limits.safeRpd <= 0) return 0;
  if (pool === "lite") {
    if (rankIndex !== 0) return 0;
    return Math.min(Math.floor(limits.safeRpd * 0.15), Number(config2?.sfLiteReservedCalls) || 20);
  }
  if (rankIndex === 0) {
    return Math.min(Math.floor(limits.rpdLimit * 0.4), Number(config2?.sfPremierReservedCalls) || 6);
  }
  if (rankIndex === 1) {
    return Math.min(
      Math.floor(limits.rpdLimit * 0.25),
      Number(config2?.sfSecondaryReservedCalls) || Math.ceil((Number(config2?.sfPremierReservedCalls) || 6) / 2)
    );
  }
  return 0;
}
__name(computePriorityReservationForModel, "computePriorityReservationForModel");
function selectBestAvailableModel(rawState, {
  pool = "premier",
  isPriorityTeam = false,
  estimatedTokens = 1e4,
  nowMs = Date.now(),
  config: config2 = DEFAULT_GEMINI_QUOTA_CONFIG,
  allowPoolFallbackToLite = false,
  preferredModels = null
} = {}) {
  const state = normalizeGeminiQuotaState(rawState, nowMs);
  const baseList = Array.isArray(preferredModels) && preferredModels.length > 0 ? preferredModels.filter((m) => !(Number(state.deprecatedModels[m] || 0) > nowMs)) : [...state.pools?.[pool] || (pool === "lite" ? DEFAULT_LITE_FALLBACK_MODELS : DEFAULT_PREMIER_FALLBACK_MODELS)];
  const candidateSequence = allowPoolFallbackToLite && pool === "premier" ? [...baseList, ...(state.pools?.lite || DEFAULT_LITE_FALLBACK_MODELS).filter((m) => !baseList.includes(m))] : baseList;
  const windowStartMs = nowMs - 6e4;
  let bestWaitOption = null;
  for (let idx = 0; idx < candidateSequence.length; idx += 1) {
    const modelId = candidateSequence[idx];
    if (Number(state.deprecatedModels[modelId] || 0) > nowMs) continue;
    const limits = resolveModelLimits(modelId, { config: config2, state });
    const usage = state.dailyUsage[modelId] || { requests: 0, tokens: 0, exhausted: false, sfRequests: 0 };
    if (usage.exhausted || limits.safeRpd <= 0) continue;
    const reserveCount = isPriorityTeam ? 0 : computePriorityReservationForModel(limits.pool, idx, limits, config2);
    const effectiveRpdCap = Math.max(0, limits.safeRpd - reserveCount);
    if (usage.requests >= effectiveRpdCap) continue;
    if (usage.tokens + estimatedTokens > limits.tpdLimit) continue;
    const recentForModel = state.recentWindow.filter((e) => e.model === modelId && Number(e.ts) >= windowStartMs).sort((a, b) => a.ts - b.ts);
    const recentCount = recentForModel.length;
    const recentTokens = recentForModel.reduce((s, e) => s + (Number(e.tokens) || 0), 0);
    const lastTs = recentForModel.length > 0 ? recentForModel[recentForModel.length - 1].ts : 0;
    let waitMs = 0;
    if (lastTs > 0 && nowMs - lastTs < limits.minSpacingMs) {
      waitMs = Math.max(waitMs, limits.minSpacingMs - (nowMs - lastTs));
    }
    if (recentCount >= limits.safeRpm && recentForModel.length > 0) {
      const oldestBlocking = recentForModel[recentCount - limits.safeRpm];
      waitMs = Math.max(waitMs, oldestBlocking.ts + 60500 - nowMs);
    }
    if (recentTokens + estimatedTokens > limits.safeTpm && recentForModel.length > 0) {
      let running = recentTokens;
      for (const entry of recentForModel) {
        running -= Number(entry.tokens) || 0;
        if (running + estimatedTokens <= limits.safeTpm) {
          waitMs = Math.max(waitMs, entry.ts + 60500 - nowMs);
          break;
        }
      }
      if (running + estimatedTokens > limits.safeTpm) {
        waitMs = Math.max(waitMs, recentForModel[recentForModel.length - 1].ts + 60500 - nowMs);
      }
    }
    const selection = {
      ok: true,
      modelId,
      pool: limits.pool,
      rankIndex: idx,
      waitMs: Math.max(0, Math.ceil(waitMs)),
      limits,
      usedRpd: usage.requests,
      effectiveRpdCap,
      reservedForPriority: reserveCount,
      usedTpd: usage.tokens,
      recentRpm: recentCount,
      recentTpm: recentTokens
    };
    if (selection.waitMs === 0) {
      return selection;
    }
    if (isPriorityTeam && idx === 0 && selection.waitMs <= 2e4) {
      return selection;
    }
    if (!bestWaitOption || selection.waitMs < bestWaitOption.waitMs) {
      bestWaitOption = selection;
    }
  }
  if (bestWaitOption) return bestWaitOption;
  return {
    ok: false,
    reason: "all_pool_models_exhausted_or_reserved",
    modelId: null,
    waitMs: 0
  };
}
__name(selectBestAvailableModel, "selectBestAvailableModel");
function recordGeminiCallOutcome(state, {
  modelId,
  status = 200,
  ok = true,
  actualTokens = 0,
  estimatedTokens = 0,
  isPriorityTeam = false,
  usedSearch = false,
  nowMs = Date.now(),
  config: config2 = DEFAULT_GEMINI_QUOTA_CONFIG
} = {}) {
  if (!state || !modelId) return state;
  const id = String(modelId).replace(/^models\//i, "").trim().toLowerCase();
  const datePt = getQuotaPacificDateKey(nowMs);
  if (state.datePt !== datePt) {
    const fresh = normalizeGeminiQuotaState(state, nowMs);
    Object.assign(state, fresh);
  }
  if (!state.dailyUsage[id]) {
    state.dailyUsage[id] = { requests: 0, tokens: 0, exhausted: false, sfRequests: 0 };
  }
  const tokensUsed = Math.max(0, Number(actualTokens) || Number(estimatedTokens) || 0);
  if (status !== 404) {
    const reservationId = arguments[1]?.reservationId || null;
    if (reservationId) {
      const idx = state.recentWindow.findIndex((e) => e && e.reservationId === reservationId);
      if (idx >= 0) {
        state.recentWindow[idx] = { ts: nowMs, model: id, tokens: tokensUsed };
      } else {
        state.recentWindow.push({ ts: nowMs, model: id, tokens: tokensUsed });
      }
    } else {
      state.recentWindow.push({ ts: nowMs, model: id, tokens: tokensUsed });
    }
    const cutoff = nowMs - 65e3;
    state.recentWindow = state.recentWindow.filter((e) => Number(e.ts) >= cutoff);
  }
  if (status === 404) {
    const days = Number(config2?.deprecatedQuarantineDays) || 7;
    state.deprecatedModels[id] = nowMs + days * 864e5;
    state.pools.premier = (state.pools.premier || []).filter((m) => m !== id);
    state.pools.lite = (state.pools.lite || []).filter((m) => m !== id);
    return state;
  }
  if (ok) {
    state.dailyUsage[id].requests += 1;
    state.dailyUsage[id].tokens += tokensUsed;
    if (isPriorityTeam) state.dailyUsage[id].sfRequests += 1;
    return state;
  }
  if (status === 429) {
    if (usedSearch) {
      return state;
    }
    state.dailyUsage[id].exhausted = true;
    const observed = state.dailyUsage[id].requests;
    if (observed >= 1) {
      const prevLearned = Number(state.learnedRpdCaps[id] || 0);
      state.learnedRpdCaps[id] = prevLearned > 0 ? Math.min(prevLearned, observed) : observed;
    }
  }
  return state;
}
__name(recordGeminiCallOutcome, "recordGeminiCallOutcome");
async function refreshGeminiModelCatalogIfDue(rawState, apiKey = "", {
  nowMs = Date.now(),
  force = false,
  timeoutMs = 8e3,
  fetchImpl = globalThis.fetch,
  config: config2 = DEFAULT_GEMINI_QUOTA_CONFIG
} = {}) {
  const state = normalizeGeminiQuotaState(rawState, nowMs);
  const intervalMs = Math.max(1, Number(config2?.catalogRefreshIntervalHours) || 24) * 36e5;
  const isDue = force || !state.catalogUpdatedAtMs || nowMs - state.catalogUpdatedAtMs >= intervalMs;
  if (!isDue || !apiKey || typeof fetchImpl !== "function") {
    return { state, refreshed: false };
  }
  try {
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(String(apiKey).trim())}&pageSize=1000`,
      { signal: AbortSignal.timeout(timeoutMs) }
    );
    if (!res.ok) return { state, refreshed: false, status: res.status };
    const json = await res.json();
    const models = Array.isArray(json?.models) ? json.models : [];
    if (models.length === 0) return { state, refreshed: false };
    const pools = buildDynamicGeminiPoolsFromCatalog(models, { state, nowMs, config: config2 });
    state.pools = {
      premier: pools.premier,
      lite: pools.lite
    };
    state.catalogUpdatedAtMs = nowMs;
    return { state, refreshed: true, modelCount: models.length };
  } catch {
    return { state, refreshed: false };
  }
}
__name(refreshGeminiModelCatalogIfDue, "refreshGeminiModelCatalogIfDue");
function reserveGeminiQuotaSlot(state, { modelId, estimatedTokens = 1e4, nowMs = Date.now() } = {}) {
  if (!state || !modelId) return null;
  const id = String(modelId).replace(/^models\//i, "").trim().toLowerCase();
  const reservationId = `res_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;
  if (!Array.isArray(state.recentWindow)) state.recentWindow = [];
  state.recentWindow.push({ ts: nowMs, model: id, tokens: Math.max(0, Number(estimatedTokens) || 0), reservationId });
  const cutoff = nowMs - 65e3;
  state.recentWindow = state.recentWindow.filter((e) => Number(e.ts) >= cutoff);
  return reservationId;
}
__name(reserveGeminiQuotaSlot, "reserveGeminiQuotaSlot");
function createSerializedQuotaMutex() {
  let chain = Promise.resolve();
  return /* @__PURE__ */ __name(function withQuotaLock(fn) {
    const next = chain.then(() => fn(), () => fn());
    chain = next.catch(() => {
    });
    return next;
  }, "withQuotaLock");
}
__name(createSerializedQuotaMutex, "createSerializedQuotaMutex");

// src/engine/linkIntegrity.js
var KNOWN_BROKEN_PATH_RULES = [
  { host: /(^|\.)nfl\.com$/i, path: /^\/news\/series\/power-rankings\/?$/i },
  { host: /(^|\.)nflmockdraftdatabase\.com$/i, path: /^\/team-needs-\d{4}\//i },
  { host: /(^|\.)espn\.com$/i, path: /^\/nfl\/draft\d{4}\/?$/i },
  { host: /(^|\.)espn\.com$/i, path: /^\/nfl\/story\/_\/page\/nflpowerrankings\/?$/i },
  { host: /(^|\.)espn\.com$/i, path: /^\/video\/clip\/?$/i },
  // ESPN Scouts Inc. internal draft-ranking IDs (id="rank-45828xx") are NOT valid CFB athlete IDs and return HTTP 404
  { host: /(^|\.)espn\.com$/i, path: /^\/college-football\/player\/_\/id\/4582[6789]\d{2}(\/|$)/i },
  { host: /(^|\.)rotowire\.com$/i, path: /^\/football\/(news\.php|headlines)(\/|$)/i }
];
var OPAQUE_URL_SHORTENER_HOST_REGEX = /^(?:www\.)?(?:dlvr\.it|bit\.ly|tinyurl\.com|t\.co|ow\.ly|buff\.ly|ift\.tt|trib\.al|goo\.gl)$/i;
var TRACKING_QUERY_PARAMS = /* @__PURE__ */ new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "ref_src",
  "ref_url",
  "_osource"
]);
function stripTrackingParams(rawUrl = "") {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim().replace(/\/_osource=[^/?#]+/gi, "/");
  if (!trimmed || !trimmed.includes("?")) return trimmed;
  try {
    const parsed = new URL(trimmed.startsWith("http://") ? `https://${trimmed.slice(7)}` : trimmed);
    let mutated = false;
    for (const key of [...parsed.searchParams.keys()]) {
      if (TRACKING_QUERY_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
        mutated = true;
      }
    }
    return mutated ? parsed.toString() : trimmed;
  } catch {
    return trimmed;
  }
}
__name(stripTrackingParams, "stripTrackingParams");
var OFF_TOPIC_LEAGUE_FILLER_HEADLINE_REGEX = /\b(survivor pool|survivor power rankings|fantasy football d\/st|fantasy spin|fantasy sleepers|fantasy tips|lineup help|waiver wire|trick plays in super bowl history|longest field goals in nfl history|redefine all-time sack list|jay-z['’]?s road to the super bowl|nfl practice squad updates|minor nfl transactions|nfl transactions:\s*(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|poll:\s*who fared best|nfl week \d+ game picks|nfl week \d+ uniforms?|week \d+ uniforms?|which high school game do you want featured|metro['’]?s [‘'"]?gold line|double-digit favorites.*double-digit spreads)\b/i;
var NON_NFL_OTHER_SPORT_HEADLINE_REGEX = /\b(warriors|lakers|celtics|knicks|nuggets|mavericks|cavaliers|clippers|grizzlies|timberwolves|pelicans|raptors|pacers|blazers|sixers|76ers|sacramento kings|phoenix suns|miami heat|milwaukee bucks|okc thunder|san antonio spurs|houston rockets|orlando magic|utah jazz|brooklyn nets|atlanta hawks|charlotte hornets|keegan murray|steph curry|draymond|lebron|jokic|giannis|nba\b|wnba\b|sf giants|san francisco giants|ny mets|new york mets|chicago cubs|cubs and mets|yankees|red sox|white sox|phillies|dodgers|astros|padres|mariners|twins|orioles|brewers|blue jays|guardians|diamondbacks|marlins|pirates|mlb\b|spring training|world series|sharks|maple leafs|bruins|blackhawks|avalanche|oilers|golden knights|kraken|canucks|red wings|flyers|nhl\b|stanley cup|gophers|big ten|march madness|ncaa tournament|final four|high school (?:football )?game|premier league|champions league|pga tour|ufc\b|wwe\b|[‘'"]madden[’'"]\s+(?:movie|exclusive\s+interview)|return of the king|alfred hitchcock)\b/i;
var COMMERCIAL_FOOD_RETAIL_BRAND_MENTION_PATTERN = "(?:@(?:mountainmikes|papajohns|dominos|littlecaesars|pizzahut|roundtablepizza|jackbox|mcdonalds|wendys|tacobell|dunkindonuts|dunkin|chickfila|wingstop|raisingcanes|chipotletweets|jerseymikes|subway|bojangles|whataburger|culvers|krispykreme|popeyes|sonicdrivein|starbucks|7eleven|wawa|sheetz|doordash|ubereats|instacart|budlight|coorslight|michelobultra|pepsi|cocacola|fanatics|nflshop)\\b|\\b(?:mountain\\s*mike['\u2019]?s|papa\\s+john['\u2019]?s|domino['\u2019]?s|little\\s+caesars|pizza\\s+hut|round\\s+table\\s+pizza|jack\\s+in\\s+the\\s+box|mcdonald['\u2019]?s|taco\\s+bell|dunkin['\u2019]?|chick-fil-a|wingstop|raising\\s+cane['\u2019]?s|jersey\\s+mike['\u2019]?s|krispy\\s+kreme|whataburger|bojangles|culver['\u2019]?s|doordash|uber\\s+eats|instacart|nfl\\s+shop|fanatics)\\b)";
var PROMO_AD_HARD_TEXT_PATTERNS = [
  // Percentage-off retail/food/merch offers (e.g., "49% off @MountainMikes", "25% off gear")
  /\b\d{1,2}%\s+off\b(?!\s+(?:the\s+(?:snap|ball|line|edge|field|injury|bench|playbook|roster|field\s+goal)|his\s+(?:normal|usual|career|pace)))/i,
  // Dollar-off / Save % / BOGO / Half-off / Free shipping (guards against "$10M off the cap")
  /\b(?:save\s+(?:up\s+to\s+)?(?:\d{1,2}%|\$\d{1,3}(?:\.\d{2})?(?!\s*[mk]\b|\s*(?:million|thousand|cap|salary|dead\s+cap|payroll|space)))|\$\d{1,3}(?:\.\d{2})?\s+off\b(?!\s*(?:the\s+)?(?:cap|salary|payroll|books|dead\s+cap))|\b(?:buy\s+one\s+get\s+one|bogo|half[\s-]off|free\s+shipping)\b)/i,
  // Promo/coupon/discount codes, app redemption, and commercial disclaimer boilerplate
  /\b(?:promo\s+code|coupon\s+code|discount\s+code|offer\s+code|(?:use|enter|with)\s+(?:app\s+)?(?:promo\s+)?code\s+[A-Z0-9]{3,}|redeem\s+(?:in\s+the\s+[\w'’\s]{0,20}app|your\s+(?:free|offer|reward|discount|deal))|(?:valid|available)\s+at\s+participating\s+(?:stores|locations|restaurants)|while\s+supplies\s+last|no\s+purchase\s+necessary|official\s+rules\s+apply|terms\s+(?:&|and)\s+conditions\s+apply)\b/i,
  // Explicit paid sponsorship / advertisement disclosures & hashtags
  /(?:^|[\s([{"'])#(?:ad|sponsored|paidpartnership|partner|promo|sweepstakes|giveaway)\b/i,
  /\b(?:paid\s+partnership\s+with|sponsored\s+(?:post|content|message|tweet|offer|promotion)|this\s+is\s+an?\s+(?:paid\s+)?advertisement)\b/i,
  // Sportsbook / DFS sign-up & deposit bonus ads (preserves normal betting-line/odds journalism)
  /\b(?:bet\s+\$\d+[\s,]+get\s+\$\d+|bonus\s+bets?|deposit\s+(?:match|bonus)|no\s+sweat\s+first\s+bet|first\s+bet\s+(?:safety\s+net|offer)|risk[\s-]free\s+bet|claim\s+your\s+(?:welcome\s+|sign[\s-]?up\s+)?bonus|gambling\s+problem\??\s+call\s+1[\s-]?800|must\s+be\s+21\+|21\+\s+(?:only|and\s+present\s+in)|new\s+(?:users|customers)\s+only)\b/i,
  // Victory / game-day food & beverage sponsor giveaways/deals (all 32 NFL clubs)
  /\b(?:free\s+(?:large\s+|medium\s+|small\s+|regular\s+|\d+-?(?:pc|piece|ct|count)\s+)?(?:pizza|slice|fries|french\s+fries|tacos?|burger|cheeseburger|whopper|big\s+mac|jumbo\s+jack|mcnuggets?|nuggets|chicken\s+sandwich|wings|coffee|iced\s+coffee|donut|doughnut|slurpee|drinks?|soda|sub|sandwich|burrito|queso|chips|pretzel|ice\s+cream|frosty|shake|biscuit|meal|entree|appetizer)|victory\s+(?:tastes\s+better|monday\s+(?:means|deal|offer|special|pizza|coffee|fries|tacos?))|\$\d(?:\.\d{2})?\s+(?:coffee|pizza|taco|burger|fries|wings|donut|sub|sandwich)|(?:win|victory|touchdown|sack|interception|shutout)\s*(?:=|means)\s*(?:free|\d{1,2}%\s+off|\$\d))/i,
  // Commercial CTA directly pairing order/grab/celebrate-with + fast-food/pizza/retail partner
  new RegExp(
    `\\b(?:order|grab|enjoy|claim|get|score|redeem|treat\\s+yourself|fuel\\s+up(?:\\s+for\\s+gameday)?\\s+with|celebrate\\s+(?:the\\s+)?(?:win|victory|gameday|game\\s+day)\\s+with)\\b[\\s\\S]{0,65}${COMMERCIAL_FOOD_RETAIL_BRAND_MENTION_PATTERN}`,
    "i"
  ),
  // Commercial sweepstakes & prize giveaways (excludes charity drives like turkey/toy/coat giveaways)
  /\b(?:sweepstakes|enter\s+(?:now\s+)?(?:to|for\s+(?:a|your)\s+chance\s+to)\s+win|chance\s+to\s+win\s+(?:a\s+|two\s+|free\s+|vip\s+)?(?:tickets?|trip|jersey|signed|autographed|gift\s+card|suite|passes?|prizes?|merch)|app\s+giveaway|(?:jersey|ticket|merch(?:andise)?|autographed|signed|gift\s+card|cash|prize|gear)\s+giveaway|win\s+(?:two\s+|free\s+|vip\s+)?(?:tickets?\s+to|a\s+signed\s+|an?\s+autographed\s+|sideline\s+passes?|a\s+vip\s+trip))\b/i,
  // Box-office ticket sales & Team Store / Pro Shop / merch sales CTAs
  /\b(?:tickets?\b[\s\S]{0,60}\b(?:set\s+to\s+go\s+on\s+sale|go(?:ing)?\s+on\s+sale|on\s+sale\s+(?:now|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|available\s+now)|single[\s-]game\s+tickets?\s+(?:on\s+sale|available)|(?:get|buy|grab|secure|claim)\s+your\s+(?:tickets?|seats?|gear|merch|jerseys?|hoodie|hat|apparel)\s+(?:now|today|here|at)|shop\s+(?:now|today|the\s+(?:new|latest|official)?\s*[\w'’\s]{0,24}(?:collection|line|gear|merch|jerseys?|apparel|drop))|available\s+now\s+at\s+(?:the\s+)?(?:team\s+store|pro\s+shop|nfl\s+shop|fanatics|shop\.)|(?:visit|check\s+out)\s+the\s+(?:team\s+store|pro\s+shop|nfl\s+shop)|new\s+merch\s+drop|limited[\s-]edition\s+(?:merch|collection|drop|jersey|hat|tee)\s+(?:available|out\s+now|shop)|season\s+ticket\s+(?:waitlist|memberships?\s+available|deposits?)|suite\s+rentals?\s+available)\b/i,
  // Corporate advertorial spotlights & app-download promos
  /\b(?:small\s+business\s+(?:all-pros?|spotlight|of\s+the\s+(?:week|game|month)|winner)|foodie\s+passport|credit\s+card\s+(?:offer|bonus|points|rewards)|open\s+an?\s+(?:account|card)\s+(?:today|now)|download\s+the\s+(?:official\s+)?[\w'’\s]{0,20}app\s+(?:today|now)\s+(?:to|for))\b/i
];
var PROMO_AD_LEAD_ONLY_PATTERNS = [
  // Official sponsor tagline when it is the headline/tweet itself (not a football video summary trailer)
  /\b(?:official\s+(?:pizza|beer|airline|wireless|bank|vehicle|truck|coffee|burger|taco|wings|sportsbook|casino|hotel|grocery|retailer|tire|insurance|partner|sponsor)\s+of\s+the\b|proud\s+(?:partner|sponsor)\s+of\s+the\b)/i,
  // Short social shoutout pairing a food/pizza/delivery brand handle with a food/drink emoji
  new RegExp(`${COMMERCIAL_FOOD_RETAIL_BRAND_MENTION_PATTERN}[\\s\\S]{0,40}[\u{1F355}\u{1F354}\u{1F32E}\u{1F35F}\u2615\u{1F369}\u{1F357}\u{1F37A}\u{1F37B}\u{1F964}]|(?:[\u{1F355}\u{1F354}\u{1F32E}\u{1F35F}\u2615\u{1F369}\u{1F357}\u{1F37A}\u{1F37B}\u{1F964}][\\s\\S]{0,40}${COMMERCIAL_FOOD_RETAIL_BRAND_MENTION_PATTERN})`, "i")
];
var PROMO_AD_URL_PATTERN = /(?:^https?:\/\/(?:www\.)?(?:shop\.[a-z0-9-]+\.com|nflshop\.com|fanatics\.com|ticketmaster\.com|seatgeek\.com|stubhub\.com|vividseats\.com|mountainmikespizza\.com|papajohns\.com|dominos\.com|littlecaesars\.com|draftkings\.com\/promo|fanduel\.com\/promo)(?:\/|$|\?)|\/(?:sweepstakes|app-giveaway|foodie-passport|small-business-(?:all-pros?|spotlight)|promotions\/|single-game-tickets|tickets-on-sale)(?:\/|$|\?))/i;
function isPromotionalAdvertisement(input = {}) {
  if (!input || typeof input !== "object") return false;
  const title2 = stripAggregatorBoilerplate(String(input.title || "").trim());
  const fullText = stripAggregatorBoilerplate(String(input.fullText || "").trim());
  const summary = stripAggregatorBoilerplate(String(input.summary || "").trim());
  const urls = [
    input.url,
    input.externalUrl,
    ...Array.isArray(input.expandedUrls) ? input.expandedUrls : []
  ].map((u) => String(u || "").trim()).filter(Boolean);
  for (const u of urls) {
    if (PROMO_AD_URL_PATTERN.test(u)) return true;
  }
  const lead = `${title2} ${fullText}`.trim();
  const combined = `${lead} ${summary}`.trim();
  if (!combined) return false;
  for (const rx of PROMO_AD_HARD_TEXT_PATTERNS) {
    if (rx.test(combined)) return true;
  }
  if (lead) {
    for (const rx of PROMO_AD_LEAD_ONLY_PATTERNS) {
      if (rx.test(lead)) return true;
    }
  }
  return false;
}
__name(isPromotionalAdvertisement, "isPromotionalAdvertisement");
var EXPLICIT_SF_ENTITY_REGEX = /(?:\b(?:49er|49ers|niners|san francisco|santa clara|levi['’]?s(?:\s+stadium)?|kyle shanahan|shanahan|john lynch|raheem morris|klay kubiak|kris kocurek|chris foerster|paraag marathe|jed york)\b|(?:^|[\s([{"',|/-])#(?:49ers|fttb)\b)/i;
var OTHER_NFL_TEAM_LEAD_REGEX = /\b(rams|seahawks|cardinals|cowboys|eagles|giants|commanders|bears|lions|packers|vikings|falcons|panthers|saints|buccaneers|bucs|bills|dolphins|patriots|jets|ravens|bengals|browns|steelers|texans|colts|jaguars|jags|titans|broncos|chiefs|raiders|chargers)\b/i;
var OTHER_NFL_TEAM_OR_CITY_PATTERN = "(?:rams|seahawks|cardinals|cowboys|eagles|giants|commanders|bears|lions|packers|vikings|falcons|panthers|saints|buccaneers|bucs|bills|dolphins|patriots|pats|jets|ravens|bengals|browns|steelers|texans|colts|jaguars|jags|titans|broncos|chiefs|raiders|chargers|arizona|atlanta|baltimore|buffalo|carolina|chicago|cincinnati|cleveland|dallas|denver|detroit|green\\s+bay|houston|indianapolis|jacksonville|kansas\\s+city|las\\s+vegas|los\\s+angeles|miami|minnesota|new\\s+england|new\\s+orleans|new\\s+york|philadelphia|pittsburgh|seattle|tampa\\s+bay|tennessee|washington)";
var NON_49ERS_STAFF_ROLE_PATTERN = "(?:head\\s+coach|interim\\s+(?:head\\s+)?coach|coach|hc|offensive\\s+coordinator|oc|defensive\\s+coordinator|dc|special\\s+teams\\s+coordinator|stc|general\\s+manager|gm|assistant(?:\\s+coach)?|coordinator|quarterbacks?\\s+coach|linebackers?\\s+coach|defensive\\s+line\\s+coach|offensive\\s+line\\s+coach|pass\\s+game\\s+coordinator|run\\s+game\\s+coordinator)";
var OTHER_TEAM_STAFF_ATTRIBUTION_REGEX = new RegExp(
  `\\b${OTHER_NFL_TEAM_OR_CITY_PATTERN}(?:['\u2019]s?)?\\s+${NON_49ERS_STAFF_ROLE_PATTERN}\\s+([A-Za-z][A-Za-z'.-]+(?:\\s+[A-Za-z][A-Za-z'.-]+)?)\\b`,
  "gi"
);
var PERSON_OTHER_TEAM_APPOSITIVE_REGEX = new RegExp(
  `\\b([A-Za-z][A-Za-z'.-]+(?:\\s+[A-Za-z][A-Za-z'.-]+)?),\\s+(?:the\\s+)?${OTHER_NFL_TEAM_OR_CITY_PATTERN}(?:['\u2019]s?)?\\s+${NON_49ERS_STAFF_ROLE_PATTERN}\\b`,
  "gi"
);
function normalizeMultilineSocialText(raw = "") {
  const s = String(raw ?? "");
  if (!s) return "";
  return s.replace(/\r\n?/g, "\n").replace(/[ \t\f\v\u00A0]+/g, " ").replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
__name(normalizeMultilineSocialText, "normalizeMultilineSocialText");
function stripAggregatorBoilerplate(text = "", { preserveNewlines = false } = {}) {
  const stripped = String(text || "").replace(/\s*The post [\s\S]*? appeared first on [^\n.]+(?:\.[a-z]{2,4})?\.?/gi, "").replace(/\s*appeared first on (?:NFLTradeRumors\.co|Pro Football Rumors|ProFootballRumors\.com)[^.\n]*\.?/gi, "");
  return preserveNewlines ? normalizeMultilineSocialText(stripped) : stripped.replace(/\s+/g, " ").trim();
}
__name(stripAggregatorBoilerplate, "stripAggregatorBoilerplate");
var TEAM_CANONICAL_HASHTAGS = Object.freeze({
  SF: ["49ers", "fttb"],
  SEA: ["seahawks", "gohawks"],
  LAR: ["rams", "ramshouse"],
  ARI: ["azcardinals", "birdgang"],
  DET: ["onepride", "detroitlions"],
  MIN: ["skol", "vikings"],
  GB: ["gopackgo", "packers"],
  CHI: ["dabears", "beardown"],
  PHI: ["flyeaglesfly", "eagles"],
  DAL: ["dallascowboys", "cowboysnation"],
  NYG: ["nygiants", "togetherblue"],
  WAS: ["raisehail", "httc", "commanders"],
  TB: ["gobucs", "wearethekrewe"],
  NO: ["whodat", "saints"],
  ATL: ["riseup", "dirtybirds"],
  CAR: ["keeppounding", "panthers"],
  BUF: ["billsmafia", "gobills"],
  MIA: ["finsup", "phinsup"],
  NE: ["nepats", "foreverne", "patriots"],
  NYJ: ["takeflight", "jetup"],
  BAL: ["ravensflock", "ravens"],
  CIN: ["whodey", "rulethejungle"],
  CLE: ["dawgpound", "browns"],
  PIT: ["herewego", "steelers"],
  HOU: ["htownmade", "wearetexans"],
  IND: ["fortheshoe", "colts"],
  JAX: ["duuuval", "jaguars"],
  TEN: ["titanup", "titans"],
  DEN: ["broncoscountry", "broncos"],
  KC: ["chiefskingdom", "chiefs"],
  LV: ["raidernation", "raiders"],
  LAC: ["boltup", "chargers"]
});
var LEAGUE_WIDE_FILM_ANALYTICS_HANDLES = /* @__PURE__ */ new Set([
  "throwthedamball",
  "ghatz_28",
  "benbbaldwin",
  "fball_insights",
  "sethwalder",
  "pff",
  "pff_moo",
  "collinsworthpff",
  "nextgenstats",
  "sumersports",
  "tejfbanalytics",
  "statsbylopez",
  "baldynfl",
  "brandonthornnfl",
  "fb_filmanalysis",
  "qbklass",
  "danorlovsky7",
  "kurt13warner",
  "nate_tice",
  "benjaminsolak",
  "minakimes",
  "brettkollmann",
  "theqbschool"
]);
var LEAGUE_WIDE_ANALYTICS_CHART_METRIC_RE = /\b(epa(?:\/play| per play)?|cpoe|dvoa|separation(?:\s+prevented)?|on[- ]ball\s+grade|coverage\s+efficiency|passer\s+rating(?:\s+allowed)?|yards\s*(?:\/|per)\s*(?:target|att|attempt|route|play)|yprr|adot|ryoe|pbwr|prwr|rswr|pressure\s+rate|pass[- ]rush\s+win\s+rate|pass[- ]block\s+win\s+rate|run[- ]block\s+win\s+rate|pff\s+grade|offensive\s+grade|defensive\s+grade|coverage\s+grade|rushing\s+grade|blocking\s+grade|success\s+rate|blitz\s+rate|man\s+vs\.?\s+zone|motion\s+rate|play[- ]action|explosive\s+play|dropbacks?|all\s+routes|min\.?\s+\d+\s+(?:snaps|targets|dropbacks|routes)|snap\s+share|percentile)\b/i;
var ANALYTICS_CHART_IMAGE_HOST_RE = /^https:\/\/(?:pbs\.twimg\.com\/media\/|cdn\.bsky\.app\/img\/)/i;
var TEAM_WIRE_REGEX_CACHE = /* @__PURE__ */ new Map();
function escapeLinkRegex(s = "") {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
__name(escapeLinkRegex, "escapeLinkRegex");
var UNAMBIGUOUS_NFL_ABBRS = [
  "ARI",
  "ATL",
  "BAL",
  "BUF",
  "CAR",
  "CHI",
  "CIN",
  "CLE",
  "DAL",
  "DEN",
  "DET",
  "GB",
  "HOU",
  "IND",
  "JAX",
  "JAC",
  "KC",
  "LAC",
  "LAR",
  "LV",
  "MIA",
  "MIN",
  "NE",
  "NYG",
  "NYJ",
  "PHI",
  "PIT",
  "SEA",
  "SF",
  "SFO",
  "TB",
  "TEN",
  "WAS",
  "WSH"
];
var TEAM_ABBR_EQUIV = {
  SF: ["SF", "SFO"],
  JAX: ["JAX", "JAC"],
  WAS: ["WAS", "WSH"],
  LAR: ["LAR"],
  LV: ["LV", "OAK"]
};
function buildTeamDivisionAndOtherMatchers(active) {
  const ownAbbrs = new Set(TEAM_ABBR_EQUIV[active.abbr] || [active.abbr]);
  const otherAbbrList = UNAMBIGUOUS_NFL_ABBRS.filter((a) => !ownAbbrs.has(a));
  const otherAbbrRe = new RegExp(`\\b(${otherAbbrList.join("|")})\\b`);
  const ownCityLow = String(active.city || "").trim().toLowerCase();
  const otherCities = [];
  const otherTokens = [];
  const divisionName = NFL_DIVISIONS[active.abbr] || "";
  const conferenceName = divisionName ? divisionName.split(" ")[0] : "";
  const divTokens = [];
  const confTokens = [];
  for (const t of ALL_NFL_TEAMS) {
    if (t.abbr === active.abbr) continue;
    otherTokens.push(escapeLinkRegex(t.nickname));
    if (t.abbr === "SF") otherTokens.push("niners");
    if (t.abbr === "TB") otherTokens.push("bucs");
    if (t.abbr === "JAX") otherTokens.push("jags");
    if (t.abbr === "NE") otherTokens.push("pats");
    const c = String(t.city || "").trim();
    if (c && c.toLowerCase() !== ownCityLow && !/^(?:new york|los angeles)$/i.test(c)) {
      otherCities.push(escapeLinkRegex(c));
    }
    const tDiv = NFL_DIVISIONS[t.abbr] || "";
    if (divisionName && tDiv === divisionName) {
      divTokens.push(escapeLinkRegex(t.nickname));
      if (t.abbr === "SF") divTokens.push("niners");
      if (t.abbr === "TB") divTokens.push("bucs");
      if (t.abbr === "JAX") divTokens.push("jags");
      if (t.abbr === "NE") divTokens.push("pats");
    }
    if (conferenceName && tDiv.startsWith(conferenceName)) {
      confTokens.push(escapeLinkRegex(t.nickname));
      if (t.abbr === "SF") confTokens.push("niners");
      if (t.abbr === "TB") confTokens.push("bucs");
      if (t.abbr === "JAX") confTokens.push("jags");
      if (t.abbr === "NE") confTokens.push("pats");
    }
  }
  const otherTeamsRe = new RegExp(`\\b(${otherTokens.join("|")})\\b`, "i");
  const otherCitiesRe = otherCities.length > 0 ? new RegExp(`\\b(${otherCities.join("|")})\\b`, "i") : /$^/;
  const divisionRe = divisionName && divTokens.length > 0 ? new RegExp(`\\b(${escapeLinkRegex(divisionName)}|${divTokens.join("|")})\\b`, "i") : /$^/;
  const conferenceRivalsRe = confTokens.length > 0 ? new RegExp(`\\b(${confTokens.join("|")})\\b`, "i") : /$^/;
  return { otherTeamsRe, otherAbbrRe, otherCitiesRe, divisionName, divisionRe, conferenceName, conferenceRivalsRe };
}
__name(buildTeamDivisionAndOtherMatchers, "buildTeamDivisionAndOtherMatchers");
function getTeamWireMatchers(team = null) {
  const active = team || getActiveTeamConfig();
  if (!active || active.abbr === "SF") {
    if (TEAM_WIRE_REGEX_CACHE.has("SF")) return TEAM_WIRE_REGEX_CACHE.get("SF");
    const sfTeam = resolveTeamConfig("SF");
    const shared2 = buildTeamDivisionAndOtherMatchers(sfTeam);
    const built2 = {
      isSf: true,
      explicitEntityRe: EXPLICIT_SF_ENTITY_REGEX,
      teamShortRe: /\b(49ers|niners|san francisco)\b/i,
      ...shared2,
      otherTeamsRe: OTHER_NFL_TEAM_LEAD_REGEX
    };
    TEAM_WIRE_REGEX_CACHE.set("SF", built2);
    return built2;
  }
  const cacheKey = active.abbr;
  if (TEAM_WIRE_REGEX_CACHE.has(cacheKey)) return TEAM_WIRE_REGEX_CACHE.get(cacheKey);
  const includeCity = !active.keywordRules?.excludeGenericCity;
  const nickList = Array.isArray(active.keywordRules?.requiredNicknames) && active.keywordRules.requiredNicknames.length > 0 ? active.keywordRules.requiredNicknames : [active.nickname];
  const tokens = new Set([
    active.fullName,
    ...nickList,
    ...includeCity ? [active.city] : [],
    active.clubDomain,
    active.coachesSeed?.hc,
    active.coachesSeed?.gm,
    active.stadium
  ].filter(Boolean).map((t) => escapeLinkRegex(String(t).trim())));
  const hashtags = (TEAM_CANONICAL_HASHTAGS[active.abbr] || []).map((h) => escapeLinkRegex(String(h).replace(/^#/, "").trim())).filter(Boolean);
  const hashtagPart = hashtags.length > 0 ? `|(?:^|[\\s([{"',|/-])#(?:${hashtags.join("|")})\\b` : "";
  const explicitEntityRe = new RegExp(`(?:\\b(?:${[...tokens].join("|")})\\b${hashtagPart})`, "i");
  const shortParts = [active.fullName, ...nickList, ...includeCity ? [active.city] : []].filter(Boolean);
  const teamShortRe = new RegExp(
    `\\b(${shortParts.map((t) => escapeLinkRegex(t)).join("|")})\\b`,
    "i"
  );
  const shared = buildTeamDivisionAndOtherMatchers(active);
  const activeNickCityPat = [active.fullName, active.nickname, active.city].filter(Boolean).map((t) => escapeLinkRegex(t)).join("|");
  const formerTeamPrefixRe = new RegExp(
    `\\b(?:former|ex[-\\s])\\s*(?:${activeNickCityPat})(?:\\s+(?:hc|oc|dc|gm|head\\s+coach|assistant|coach|coordinator|qb|rb|fb|wr|te|ol|dl|lb|cb|db|de|dt|s|k|p|ls|exec|executive|scout))?\\b`,
    "gi"
  );
  const historicalBioRe = new RegExp(
    `\\b(originally signed (?:on )?with (?:the )?(?:${activeNickCityPat})|(?:was )?(?:selected|drafted|taken) [\\s\\S]{0,55}by (?:the )?(?:${activeNickCityPat})|began (?:his|their) (?:nfl )?career with (?:the )?(?:${activeNickCityPat})|spent (?:time|his rookie|the \\d{4} season|\\d+ seasons?) with (?:the )?(?:${activeNickCityPat})|stint with (?:the )?(?:${activeNickCityPat}))\\b`,
    "i"
  );
  const built = { isSf: false, explicitEntityRe, teamShortRe, formerTeamPrefixRe, historicalBioRe, ...shared };
  TEAM_WIRE_REGEX_CACHE.set(cacheKey, built);
  return built;
}
__name(getTeamWireMatchers, "getTeamWireMatchers");
var COMMERCIAL_FANTASY_BETTING_URL_RE = /\/(?:news\/(?:bet-|fantasy-|free-pff-mock-draft-simulator)|fantasy\/|betting\/|sportsbook\/|odds\/|picks-and-predictions\/)/i;
var COMMERCIAL_FANTASY_BETTING_TEXT_RE = /\b(same[- ]game\s+parlay|best\s+bets?|prop\s+bets?|player\s+props?|against\s+the\s+spread|ats\s+picks?|moneyline\s+picks?|betting\s+odds|betting\s+picks?|parlay\s+picks?|fantasy\s+football|fantasy\s+worksheet|fantasy\s+rankings?|fantasy\s+sleepers?|fantasy\s+spin|fantasy\s+tips|fantasy\s+start|start\/sit|start-worthy|waiver\s+wire|lineup\s+help|survivor\s+pool|mock\s+draft\s+simulator|unlock\s+the\s+full\s+pff|draftsgiving|promo\s+code|sign[- ]?up\s+bonus|value\s+players\s+from\s+this\s+point\s+forward|for\s+production\s+or\s+trade\s+discussions|trade\s+value\s+chart|rest[- ]of[- ]season\s+(?:rankings?|value|outlook)|tough\s+flex\s+decision|flex\s+decision|flex\s+rankings?|eric\s+karabell|liz\s+loza|tristan\s+cockcroft|half[- ]ppr|\bppr\s+(?:rankings?|value|flex|wr|rb|te))\b/i;
function isCommercialFantasyOrBettingFiller(title2 = "", summary = "", url = "") {
  const u = String(url || "").trim();
  if (u && COMMERCIAL_FANTASY_BETTING_URL_RE.test(u)) return true;
  const combined = `${String(title2 || "").trim()} ${String(summary || "").trim()}`.trim();
  if (!combined) return false;
  return COMMERCIAL_FANTASY_BETTING_TEXT_RE.test(combined);
}
__name(isCommercialFantasyOrBettingFiller, "isCommercialFantasyOrBettingFiller");
function sanitizeTweetInlineLinkUrl(rawUrl, fallbackUrl = null) {
  if (typeof rawUrl !== "string") return fallbackUrl;
  const trimmed = rawUrl.trim();
  if (!trimmed) return fallbackUrl;
  if (/(^|\/)(undefined|null|NaN)(\/|$|\?)/i.test(trimmed)) return fallbackUrl;
  const httpsUrl = trimmed.startsWith("http://") ? `https://${trimmed.slice(7)}` : trimmed;
  const collapsedSlashes = httpsUrl.replace(/^(https:\/\/[^/?#]+)\/\/+/i, "$1/");
  const upgraded = stripTrackingParams(collapsedSlashes);
  let parsed;
  try {
    parsed = new URL(upgraded);
  } catch {
    return fallbackUrl;
  }
  if (parsed.protocol !== "https:") return fallbackUrl;
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname || "/";
  if (!host || !host.includes(".") || /^(?:localhost|127\.|0\.0\.0\.0)/.test(host)) return fallbackUrl;
  if (OPAQUE_URL_SHORTENER_HOST_REGEX.test(host)) return fallbackUrl;
  for (const broken of KNOWN_BROKEN_PATH_RULES) {
    if (broken.host.test(host) && broken.path.test(pathname)) {
      return fallbackUrl;
    }
  }
  return upgraded;
}
__name(sanitizeTweetInlineLinkUrl, "sanitizeTweetInlineLinkUrl");
var MARKDOWN_BALANCED_URL_BODY = "(?:[^\\s()]|\\((?:[^\\s()]|\\([^\\s()]*\\))*\\))+";
var MARKDOWN_HTTPS_INLINE_LINK_SOURCE = `\\[([^\\]]{1,80})\\]\\((https:\\/\\/${MARKDOWN_BALANCED_URL_BODY})\\)`;
var MARKDOWN_ANY_INLINE_LINK_SOURCE = `\\[([^\\]]{1,80})\\]\\((${MARKDOWN_BALANCED_URL_BODY})\\)`;
var HISTORICAL_OR_RETIRED_SPOTLIGHT_RE = /\b(in\s+his\s+last\s+season|last\s+season|retired|hall\s+of\s+fame|all[- ]time|in\s+20(?:0\d|1\d|2[0-5])\b|super\s+bowl\s+(?:[lvxi]+|\d+)|in\s+the\s+super\s+bowl|aaron\s+donald|tom\s+brady|peyton\s+manning|drew\s+brees|j\.?j\.?\s+watt|luke\s+kuechly)\b/i;
var MULTI_TEAM_OR_GROUP_CHART_RE = /\b(all\s+routes|all\s+32|nfl\s+(?:qbs|wrs|cbs|rbs|tes|defenses|offenses|teams)|leaders|league[- ]wide|across\s+the\s+nfl|cb\s+separation|qb\s+epa|team\s+tiers|efficiency|coverage\s+efficiency|pass[- ]rush\s+win\s+rate\s+leaders|pass[- ]block\s+win\s+rate\s+leaders)\b/i;
var SINGLE_PLAYER_LEAD_SPOTLIGHT_RE = /^(?:[A-Z][a-z'.-]{2,}\s+[A-Z][a-z'.-]{2,}\s+(?:was|is|has|had|leads|led|ranked|ranks|finished|posted|averaged|recorded)|one\s+matchup\s+to\s+watch\s+in\s+the\s+opener)\b/;
function isLeagueWideFilmAnalyticsTweet(item = {}, teamInput = null, { nowMs = Date.now(), maxAgeDays = 10 } = {}) {
  if (!item || typeof item !== "object") return false;
  if (item.publishedAt) {
    const pubMs = Date.parse(item.publishedAt);
    if (Number.isFinite(pubMs) && nowMs - pubMs > maxAgeDays * 864e5) {
      return false;
    }
  }
  const text = stripAggregatorBoilerplate(
    `${item.title || ""} ${item.fullText || ""} ${item.summary || ""}`.trim()
  );
  if (!text || text.length < 10) return false;
  if (isPromotionalAdvertisement(item)) return false;
  if (OFF_TOPIC_LEAGUE_FILLER_HEADLINE_REGEX.test(text) || NON_NFL_OTHER_SPORT_HEADLINE_REGEX.test(text)) {
    return false;
  }
  if (isCommercialFantasyOrBettingFiller(text, "", item.url || "")) {
    return false;
  }
  const handleClean = String(item.authorHandle || "").replace(/^@/, "").trim().toLowerCase();
  const isVerifiedAnalyticsCreator = LEAGUE_WIDE_FILM_ANALYTICS_HANDLES.has(handleClean) || Boolean(item.isVerifiedAnalyticsCreator);
  if (!isVerifiedAnalyticsCreator) return false;
  const imgUrl = String(item.imageUrl || "").trim();
  const hasChartMedia = ANALYTICS_CHART_IMAGE_HOST_RE.test(imgUrl) || Boolean(item.videoStreamUrl);
  if (!hasChartMedia) return false;
  const metricHits = text.match(new RegExp(LEAGUE_WIDE_ANALYTICS_CHART_METRIC_RE.source, "gi")) || [];
  if (metricHits.length === 0) return false;
  const matchers = getTeamWireMatchers(teamInput);
  const mentionsActiveTeam = matchers.explicitEntityRe.test(text);
  if (!mentionsActiveTeam && (matchers.otherTeamsRe.test(text) || matchers.otherAbbrRe.test(text) || matchers.otherCitiesRe.test(text))) {
    return false;
  }
  if (!mentionsActiveTeam && HISTORICAL_OR_RETIRED_SPOTLIGHT_RE.test(text)) {
    return false;
  }
  if (!mentionsActiveTeam && SINGLE_PLAYER_LEAD_SPOTLIGHT_RE.test(text) && !MULTI_TEAM_OR_GROUP_CHART_RE.test(text)) {
    return false;
  }
  return true;
}
__name(isLeagueWideFilmAnalyticsTweet, "isLeagueWideFilmAnalyticsTweet");
var ALLOWED_INLINE_VIDEO_STREAM_HOST_RE = /^(?:video\.twimg\.com|espnmedia-cdn\.akamaized\.net|media\.video-cdn\.espn\.com|media\.tenor\.com|c\.tenor\.com|video\.bsky\.app)$/i;
function isAllowedInlineVideoStreamUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    if (ALLOWED_INLINE_VIDEO_STREAM_HOST_RE.test(parsed.hostname)) return true;
    if (/^bsky\.social$/i.test(parsed.hostname) && parsed.pathname === "/xrpc/com.atproto.sync.getBlob") {
      return Boolean(parsed.searchParams.get("did") && parsed.searchParams.get("cid"));
    }
    return false;
  } catch {
    return false;
  }
}
__name(isAllowedInlineVideoStreamUrl, "isAllowedInlineVideoStreamUrl");
function extractXSyndicationMedia(syn) {
  if (!syn || typeof syn !== "object") {
    return {
      mp4Url: "",
      isAnimatedGif: false,
      durationMs: 0,
      posterUrl: "",
      imageUrl: "",
      imageUrls: [],
      isPhoto: false
    };
  }
  const mp4Url = selectBestXSyndicationMp4(syn);
  const mediaDetails = Array.isArray(syn.mediaDetails) ? syn.mediaDetails : [];
  const gifMedia = mediaDetails.find((m) => m?.type === "animated_gif");
  const vidMedia = mediaDetails.find((m) => m?.type === "video" || m?.type === "animated_gif");
  const isAnimatedGif = Boolean(
    mp4Url && (Boolean(gifMedia) || String(syn?.video?.contentType || "").toLowerCase() === "gif" || /\/tweet_video\//i.test(mp4Url))
  );
  const durationMs = Number(
    syn.video?.durationMs || vidMedia?.video_info?.duration_millis || mediaDetails[0]?.video_info?.duration_millis || 0
  );
  const posterUrl = String(
    vidMedia?.media_url_https || syn.video?.poster || mediaDetails[0]?.media_url_https || ""
  ).trim();
  const photoUrls = [];
  const seenPhotos = /* @__PURE__ */ new Set();
  const pushPhoto = /* @__PURE__ */ __name((raw) => {
    const clean = String(raw || "").trim();
    if (!clean || !clean.startsWith("https://") || seenPhotos.has(clean) || photoUrls.length >= 4) return;
    seenPhotos.add(clean);
    photoUrls.push(clean);
  }, "pushPhoto");
  if (Array.isArray(syn.photos)) {
    for (const p of syn.photos) pushPhoto(p?.url);
  }
  for (const m of mediaDetails) {
    if (m?.type === "photo") pushPhoto(m?.media_url_https);
  }
  const photoUrl = photoUrls[0] || "";
  const imageUrl = (mp4Url ? posterUrl || photoUrl : photoUrl || posterUrl) || "";
  const distinctPhotoUrls = mp4Url ? photoUrls.filter((u) => u !== posterUrl) : photoUrls;
  return {
    mp4Url,
    isAnimatedGif,
    durationMs: Number.isFinite(durationMs) ? durationMs : 0,
    posterUrl: posterUrl.startsWith("https://") ? posterUrl : "",
    imageUrl: imageUrl.startsWith("https://") ? imageUrl : "",
    imageUrls: distinctPhotoUrls,
    isPhoto: Boolean(!mp4Url && photoUrl.startsWith("https://"))
  };
}
__name(extractXSyndicationMedia, "extractXSyndicationMedia");
function selectBestXSyndicationMp4(syn) {
  if (!syn || typeof syn !== "object") return "";
  const candidatesByUrl = /* @__PURE__ */ new Map();
  let seq = 0;
  const addCandidate = /* @__PURE__ */ __name((rawUrl, rawBitrate) => {
    if (typeof rawUrl !== "string" || !rawUrl.startsWith("https://")) return;
    const cleanUrl = rawUrl.trim();
    const bitrate = Number(rawBitrate) > 0 ? Number(rawBitrate) : 0;
    const dimMatch = cleanUrl.match(/\/(\d{2,4})x(\d{2,4})\//);
    const pMatch = !dimMatch ? cleanUrl.match(/\/(\d{3,4})p(?:\.mp4|\/|\b)/i) : null;
    let width = 0;
    let height = 0;
    if (dimMatch) {
      width = Number(dimMatch[1]) || 0;
      height = Number(dimMatch[2]) || 0;
    } else if (pMatch) {
      const p = Number(pMatch[1]) || 0;
      height = p;
      width = Math.round(p * 16 / 9);
    }
    const pixels = width * height;
    const minDim = width > 0 && height > 0 ? Math.min(width, height) : 0;
    const score = bitrate > 0 ? bitrate : pixels > 0 ? pixels * 3 : seq + 1;
    const existing = candidatesByUrl.get(cleanUrl);
    if (!existing || score > existing.score || bitrate > 0 && existing.bitrate === 0) {
      candidatesByUrl.set(cleanUrl, {
        url: cleanUrl,
        bitrate,
        minDim,
        pixels,
        score,
        order: existing ? existing.order : seq++
      });
    }
  }, "addCandidate");
  if (Array.isArray(syn.mediaDetails)) {
    for (const md of syn.mediaDetails) {
      const variants = md?.video_info?.variants;
      if (!Array.isArray(variants)) continue;
      for (const v of variants) {
        if (v?.content_type === "video/mp4") {
          addCandidate(v.url, v.bitrate);
        }
      }
    }
  }
  if (Array.isArray(syn.video?.variants)) {
    for (const v of syn.video.variants) {
      if (v?.type === "video/mp4") {
        addCandidate(v.src || v.url, v.bitrate);
      }
    }
  }
  const all = [...candidatesByUrl.values()];
  if (all.length === 0) return "";
  all.sort((a, b) => b.score - a.score || b.pixels - a.pixels || b.order - a.order);
  const mobileHdSweetSpot = all.find(
    (c) => c.score <= 5e6 && (c.minDim >= 720 || c.score >= 15e5)
  );
  return (mobileHdSweetSpot || all[0]).url;
}
__name(selectBestXSyndicationMp4, "selectBestXSyndicationMp4");
var HTML_NAMED_ENTITIES = Object.freeze({
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ensp: " ",
  emsp: " ",
  thinsp: " ",
  rsquo: "\u2019",
  lsquo: "\u2018",
  rdquo: "\u201D",
  ldquo: "\u201C",
  sbquo: "\u201A",
  bdquo: "\u201E",
  laquo: "\xAB",
  raquo: "\xBB",
  lsaquo: "\u2039",
  rsaquo: "\u203A",
  prime: "\u2032",
  Prime: "\u2033",
  ndash: "\u2013",
  mdash: "\u2014",
  minus: "\u2212",
  hellip: "\u2026",
  bull: "\u2022",
  middot: "\xB7",
  sdot: "\u22C5",
  times: "\xD7",
  divide: "\xF7",
  plusmn: "\xB1",
  copy: "\xA9",
  reg: "\xAE",
  trade: "\u2122",
  deg: "\xB0",
  cent: "\xA2",
  pound: "\xA3",
  euro: "\u20AC",
  yen: "\xA5",
  sect: "\xA7",
  para: "\xB6",
  dagger: "\u2020",
  Dagger: "\u2021",
  larr: "\u2190",
  rarr: "\u2192",
  uarr: "\u2191",
  darr: "\u2193",
  harr: "\u2194",
  lArr: "\u21D0",
  rArr: "\u21D2",
  frac12: "\xBD",
  frac14: "\xBC",
  frac34: "\xBE",
  sup1: "\xB9",
  sup2: "\xB2",
  sup3: "\xB3",
  ordf: "\xAA",
  ordm: "\xBA",
  shy: "",
  zwnj: "",
  zwj: "",
  aacute: "\xE1",
  Aacute: "\xC1",
  agrave: "\xE0",
  Agrave: "\xC0",
  acirc: "\xE2",
  Acirc: "\xC2",
  atilde: "\xE3",
  Atilde: "\xC3",
  auml: "\xE4",
  Auml: "\xC4",
  aring: "\xE5",
  Aring: "\xC5",
  ccedil: "\xE7",
  Ccedil: "\xC7",
  eacute: "\xE9",
  Eacute: "\xC9",
  egrave: "\xE8",
  Egrave: "\xC8",
  ecirc: "\xEA",
  Ecirc: "\xCA",
  euml: "\xEB",
  Euml: "\xCB",
  iacute: "\xED",
  Iacute: "\xCD",
  igrave: "\xEC",
  Igrave: "\xCC",
  icirc: "\xEE",
  Icirc: "\xCE",
  iuml: "\xEF",
  Iuml: "\xCF",
  ntilde: "\xF1",
  Ntilde: "\xD1",
  oacute: "\xF3",
  Oacute: "\xD3",
  ograve: "\xF2",
  Ograve: "\xD2",
  ocirc: "\xF4",
  Ocirc: "\xD4",
  otilde: "\xF5",
  Otilde: "\xD5",
  ouml: "\xF6",
  Ouml: "\xD6",
  uacute: "\xFA",
  Uacute: "\xDA",
  ugrave: "\xF9",
  Ugrave: "\xD9",
  ucirc: "\xFB",
  Ucirc: "\xDB",
  uuml: "\xFC",
  Uuml: "\xDC",
  yacute: "\xFD",
  Yacute: "\xDD",
  yuml: "\xFF",
  Yuml: "\u0178"
});
var HTML5_WIN1252_C1_MAP = Object.freeze({
  128: "\u20AC",
  130: "\u201A",
  131: "\u0192",
  132: "\u201E",
  133: "\u2026",
  134: "\u2020",
  135: "\u2021",
  136: "\u02C6",
  137: "\u2030",
  138: "\u0160",
  139: "\u2039",
  140: "\u0152",
  142: "\u017D",
  145: "\u2018",
  146: "\u2019",
  147: "\u201C",
  148: "\u201D",
  149: "\u2022",
  150: "\u2013",
  151: "\u2014",
  152: "\u02DC",
  153: "\u2122",
  154: "\u0161",
  155: "\u203A",
  156: "\u0153",
  158: "\u017E",
  159: "\u0178"
});
var HTML_ENTITY_TOKEN_RE = /&(?:#[xX]([0-9a-fA-F]{1,6})|#(\d{1,7})|([a-zA-Z][a-zA-Z0-9]{1,12}));/g;
var HTML_COMMENT_RE = /<!--[\s\S]*?-->/g;
var IE_CONDITIONAL_COMMENT_RE = /<!--?\[(?:if\b[^\]]*|endif)\](?:--)?>/gi;
var REAL_HTML_TAG_RE = /<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s+[^<>]*)?\/?>/g;
var KNOWN_ESCAPED_HTML_TAG_RE = /<\/?(?:a|abbr|article|aside|b|blockquote|br|caption|code|dd|del|details|div|dl|dt|em|figcaption|figure|font|footer|h[1-6]|header|hr|i|iframe|img|ins|li|main|mark|nav|ol|p|picture|pre|q|s|section|small|source|span|strong|sub|summary|sup|table|tbody|td|tfoot|th|thead|time|tr|u|ul|video)(?:\s+[^<>]*)?\/?>/gi;
function decodeHtmlCodePoint(cp, fallback) {
  if (!Number.isInteger(cp) || cp < 0 || cp > 1114111) return fallback;
  if (cp === 160) return " ";
  if (cp === 173) return "";
  if (cp >= 128 && cp <= 159) return HTML5_WIN1252_C1_MAP[cp] ?? fallback;
  if (cp >= 55296 && cp <= 57343) return fallback;
  if (cp < 32 && cp !== 9 && cp !== 10 && cp !== 13) return fallback;
  try {
    return String.fromCodePoint(cp);
  } catch {
    return fallback;
  }
}
__name(decodeHtmlCodePoint, "decodeHtmlCodePoint");
function decodeHtmlEntities(str = "", { maxPasses = 2 } = {}) {
  let out = String(str ?? "");
  if (!out || !out.includes("&")) return out;
  const passes = Math.max(1, Math.min(3, Number(maxPasses) || 2));
  for (let i = 0; i < passes; i += 1) {
    const next = out.replace(HTML_ENTITY_TOKEN_RE, (full, hex, dec, named) => {
      if (hex !== void 0) return decodeHtmlCodePoint(parseInt(hex, 16), full);
      if (dec !== void 0) return decodeHtmlCodePoint(parseInt(dec, 10), full);
      if (named !== void 0) {
        if (Object.prototype.hasOwnProperty.call(HTML_NAMED_ENTITIES, named)) {
          return HTML_NAMED_ENTITIES[named];
        }
        const lower = named.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(HTML_NAMED_ENTITIES, lower)) {
          return HTML_NAMED_ENTITIES[lower];
        }
      }
      return full;
    });
    if (next === out) break;
    out = next;
    if (!out.includes("&")) break;
  }
  return out;
}
__name(decodeHtmlEntities, "decodeHtmlEntities");
function stripHtmlAndDecodeEntities(str = "", { preserveNewlines = false } = {}) {
  const raw = String(str ?? "");
  if (!raw) return "";
  let out = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(HTML_COMMENT_RE, " ").replace(IE_CONDITIONAL_COMMENT_RE, " ").replace(/<br\s*\/?>/gi, preserveNewlines ? "\n" : " ").replace(REAL_HTML_TAG_RE, " ");
  if (out.includes("&")) {
    out = decodeHtmlEntities(out, { maxPasses: 2 });
    if (out.includes("<")) {
      out = out.replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(HTML_COMMENT_RE, " ").replace(IE_CONDITIONAL_COMMENT_RE, " ").replace(KNOWN_ESCAPED_HTML_TAG_RE, " ");
    }
  }
  return preserveNewlines ? normalizeMultilineSocialText(out) : out.replace(/\s+/g, " ").trim();
}
__name(stripHtmlAndDecodeEntities, "stripHtmlAndDecodeEntities");
function sanitizePlayerDisplayName(raw = "") {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (!s.includes("<") && !s.includes(">") && !s.includes("&")) return s;
  return stripHtmlAndDecodeEntities(s).replace(/^[^A-Za-z0-9]+/, "").trim();
}
__name(sanitizePlayerDisplayName, "sanitizePlayerDisplayName");

// src/engine/beatAttributionEngine.js
var TRUST_TIER_LABELS = {
  1: "Tier 1 \u2022 Primary Trusted",
  2: "Tier 2 \u2022 Verified Beat & Film",
  3: "Tier 3 \u2022 Viable Column & Sideline"
};
var BEAT_REPORTER_DIRECTORY = [
  // Tier 1: Official Podium + Primary Credentialed 49ers Beat + Top National Transaction Insiders
  { id: "kyle_shanahan", name: "Kyle Shanahan", handle: "@49ers", outletId: "49ers_official", outletName: "49ers Official", trustTier: 1, credibilityScore: 99, teamAbbr: "SF" },
  { id: "john_lynch", name: "John Lynch", handle: "@JohnLynch49ers", outletId: "49ers_official", outletName: "49ers Official", trustTier: 1, credibilityScore: 97, teamAbbr: "SF" },
  { id: "49ers_news", name: "San Francisco 49ers Official", handle: "@49ers", outletId: "49ers_official", outletName: "49ers.com Official", trustTier: 1, credibilityScore: 98, teamAbbr: "SF" },
  { id: "brianna_jeannel", name: "Briana Jeannel", handle: "@BrianaJeannel", outletId: "49ers_official", outletName: "49ers.com", trustTier: 1, credibilityScore: 95, aliases: ["brianna jeannel", "brooke evans"], teamAbbr: "SF" },
  { id: "matt_maiocco", name: "Matt Maiocco", handle: "@MaioccoNBCS", outletId: "nbcsba", outletName: "NBC Sports Bay Area", trustTier: 1, credibilityScore: 98, teamAbbr: "SF" },
  { id: "nick_wagoner", name: "Nick Wagoner", handle: "@nwagoner", outletId: "espn", outletName: "ESPN 49ers Beat", trustTier: 1, credibilityScore: 98, teamAbbr: "SF" },
  { id: "matt_barrows", name: "Matt Barrows", handle: "@mattbarrows", outletId: "athletic", outletName: "The Athletic", trustTier: 1, credibilityScore: 98, teamAbbr: "SF" },
  { id: "david_lombardi", name: "David Lombardi", handle: "@LombardiHimself", outletId: "sf_standard", outletName: "The SF Standard", trustTier: 1, credibilityScore: 95, teamAbbr: "SF" },
  { id: "jennifer_lee_chan", name: "Jennifer Lee Chan", handle: "@jenniferleechan", outletId: "nbcsba", outletName: "NBC Sports Bay Area", trustTier: 1, credibilityScore: 95, teamAbbr: "SF" },
  { id: "eric_branch", name: "Eric Branch", handle: "@Eric_Branch", outletId: "sf_chronicle", outletName: "SF Chronicle", trustTier: 1, credibilityScore: 95, teamAbbr: "SF" },
  { id: "cam_inman", name: "Cam Inman", handle: "@CamInman", outletId: "bay_area_news", outletName: "Bay Area News Group", trustTier: 1, credibilityScore: 95, teamAbbr: "SF" },
  { id: "adam_schefter", name: "Adam Schefter", handle: "@AdamSchefter", outletId: "espn", outletName: "ESPN NFL Insider", trustTier: 1, credibilityScore: 99 },
  { id: "ian_rapoport", name: "Ian Rapoport", handle: "@RapSheet", outletId: "nfl_network", outletName: "NFL Network", trustTier: 1, credibilityScore: 98 },
  { id: "tom_pelissero", name: "Tom Pelissero", handle: "@TomPelissero", outletId: "nfl_network", outletName: "NFL Network", trustTier: 1, credibilityScore: 97 },
  { id: "mike_garafolo", name: "Mike Garafolo", handle: "@MikeGarafolo", outletId: "nfl_network", outletName: "NFL Network", trustTier: 1, credibilityScore: 96 },
  // Tier 2: Verified Beat Reporters, National Reporters, Cap & All-22 Film Analysts
  { id: "harrison_rich", name: "Harrison Rich", handle: "@harrisonrich_", outletId: "sf_chronicle", outletName: "San Francisco Chronicle", trustTier: 2, credibilityScore: 88, teamAbbr: "SF" },
  { id: "matt_lively", name: "Matt Lively", handle: "@mattblively", outletId: "knbr_radio", outletName: "CBS News Bay Area (KPIX)", trustTier: 2, credibilityScore: 90, teamAbbr: "SF" },
  { id: "chris_biderman", name: "Chris Biderman", handle: "@ChrisBiderman", outletId: "youtube_film", outletName: "Candlestick Chronicles", trustTier: 2, credibilityScore: 90, teamAbbr: "SF" },
  { id: "dianna_russini", name: "Dianna Russini", handle: "@DMRussini", outletId: "nfl_network", outletName: "The Russini Report", trustTier: 2, credibilityScore: 94 },
  { id: "albert_breer", name: "Albert Breer", handle: "@AlbertBreer", outletId: "nfl_network", outletName: "MMQB / SI", trustTier: 2, credibilityScore: 92 },
  { id: "field_yates", name: "Field Yates", handle: "@FieldYates", outletId: "espn", outletName: "ESPN NFL", trustTier: 2, credibilityScore: 92 },
  { id: "jeremy_fowler", name: "Jeremy Fowler", handle: "@JFowlerESPN", outletId: "espn", outletName: "ESPN NFL", trustTier: 2, credibilityScore: 91 },
  { id: "jordan_schultz", name: "Jordan Schultz", handle: "@Schultz_Report", outletId: "nfl_network", outletName: "NFL Insider", trustTier: 2, credibilityScore: 88 },
  { id: "aaron_wilson", name: "Aaron Wilson", handle: "@AaronWilson_NFL", outletId: "nfl_network", outletName: "KPRC 2 NFL", trustTier: 2, credibilityScore: 90 },
  { id: "vic_tafur", name: "Vic Tafur", handle: "@VicTafur", outletId: "athletic", outletName: "The Athletic", trustTier: 2, credibilityScore: 89, teamAbbr: "SF" },
  { id: "tim_kawakami", name: "Tim Kawakami", handle: "@timkawakami", outletId: "sf_standard", outletName: "The SF Standard", trustTier: 2, credibilityScore: 89, teamAbbr: "SF" },
  { id: "tim_ryan", name: "Tim Ryan", handle: "@TimRyan99", outletId: "knbr_radio", outletName: "KNBR / 49ers Radio", trustTier: 2, credibilityScore: 93, handleAliases: ["@TimRyan49ers"], teamAbbr: "SF" },
  { id: "greg_papa", name: "Greg Papa", handle: "", outletId: "knbr_radio", outletName: "KNBR / 49ers Radio", trustTier: 2, credibilityScore: 88, profileUrl: "https://www.knbr.com/49ers/", teamAbbr: "SF" },
  { id: "guy_haberman", name: "Guy Haberman", handle: "@GuyHaberman", outletId: "youtube_film", outletName: "Haberman & Middlekauff", trustTier: 2, credibilityScore: 91, teamAbbr: "SF" },
  { id: "rob_guerrera", name: 'Rob "Stats" Guerrera', handle: "@StatsOnFire", outletId: "youtube_film", outletName: "The Gold Standard", trustTier: 2, credibilityScore: 90, aliases: ["rob guerrera"], teamAbbr: "SF" },
  { id: "john_chapman", name: "John Chapman", handle: "@JL_Chapman", outletId: "youtube_film", outletName: "49ers Rush", trustTier: 2, credibilityScore: 90, teamAbbr: "SF" },
  { id: "brian_peacock", name: "Brian Peacock", handle: "@BDPeacock", outletId: "youtube_film", outletName: "Locked On 49ers", trustTier: 2, credibilityScore: 90, teamAbbr: "SF" },
  { id: "eric_crocker", name: "Eric Crocker", handle: "@Crocky209", outletId: "youtube_film", outletName: "Locked On 49ers", trustTier: 2, credibilityScore: 91, handleAliases: ["@eric_crocker"], teamAbbr: "SF" },
  { id: "jonnydel", name: "Jonnydel's Football Academy", handle: "@jonnydels", outletId: "youtube_film", outletName: "Jonnydel's FA", category: "film", trustTier: 2, credibilityScore: 93, aliases: ["jonnydel"], handleAliases: ["@SulligentHUB", "@jonnydelsfa"], teamAbbr: "SF" },
  { id: "brady_grustas", name: "Brady Grustas", handle: "@GrustasBrady", outletId: "youtube_film", outletName: "49ers Film Clips", category: "film", trustTier: 2, credibilityScore: 87, teamAbbr: "SF" },
  { id: "brian_baldinger", name: "Brian Baldinger", handle: "@BaldyNFL", outletId: "national_film", outletName: "Baldy's Breakdowns", category: "film_analyst", scope: "national", trustTier: 1, credibilityScore: 95, aliases: ["baldy", "baldy's breakdowns"] },
  { id: "brandon_thorn", name: "Brandon Thorn", handle: "@BrandonThornNFL", outletId: "national_film", outletName: "Trench Warfare", category: "film_analyst", scope: "national", trustTier: 1, credibilityScore: 94, aliases: ["trench warfare"] },
  { id: "ted_nguyen", name: "Ted Nguyen", handle: "@FB_FilmAnalysis", outletId: "national_film", outletName: "The Athletic Film", category: "film_analyst", scope: "national", trustTier: 1, credibilityScore: 94 },
  { id: "tej_seth", name: "Tej Seth", handle: "@tejfbanalytics", outletId: "national_film", outletName: "SumerSports Analytics", category: "analytics", scope: "national", trustTier: 2, credibilityScore: 91 },
  { id: "sumersports", name: "SumerSports", handle: "@SumerSports", outletId: "national_film", outletName: "SumerSports", category: "analytics", scope: "national", trustTier: 2, credibilityScore: 91 },
  { id: "timo_riske", name: "Timo Riske", handle: "@PFF_Moo", outletId: "national_film", outletName: "PFF Analytics", category: "analytics", scope: "national", trustTier: 2, credibilityScore: 90 },
  { id: "derrik_klassen", name: "Derrik Klassen", handle: "@QBKlass", outletId: "national_film", outletName: "All-22 Film", category: "film_analyst", scope: "national", trustTier: 2, credibilityScore: 91 },
  { id: "dan_orlovsky", name: "Dan Orlovsky", handle: "@danorlovsky7", outletId: "espn", outletName: "ESPN NFL Film", category: "film_analyst", scope: "national", trustTier: 2, credibilityScore: 90 },
  { id: "kurt_warner", name: "Kurt Warner", handle: "@kurt13warner", outletId: "national_film", outletName: "QB Confidential", category: "film_analyst", scope: "national", trustTier: 1, credibilityScore: 93, aliases: ["qb confidential"] },
  { id: "cris_collinsworth", name: "Cris Collinsworth", handle: "@CollinsworthPFF", outletId: "national_film", outletName: "PFF", category: "analytics", scope: "national", trustTier: 2, credibilityScore: 91, aliases: ["collinsworth"] },
  { id: "judah_fortgang", name: "Judah Fortgang", handle: "@throwthedamball", outletId: "national_film", outletName: "PFF Analytics", category: "analytics", scope: "national", trustTier: 2, credibilityScore: 91, aliases: ["jrfortgang", "judah fortgang (pff)"] },
  { id: "george_hatzadony", name: "George Hatzadony", handle: "@ghatz_28", outletId: "national_film", outletName: "Statyx NFL", category: "analytics", scope: "national", trustTier: 2, credibilityScore: 88, aliases: ["statyx"] },
  { id: "nate_tice", name: "Nate Tice", handle: "@Nate_Tice", outletId: "national_film", outletName: "Yahoo Sports NFL", category: "film_analyst", scope: "national", trustTier: 1, credibilityScore: 93 },
  { id: "ben_baldwin", name: "Ben Baldwin", handle: "@benbbaldwin", outletId: "national_film", outletName: "rbsdm / NFL Analytics", category: "analytics", scope: "national", trustTier: 2, credibilityScore: 91 },
  { id: "seth_walder", name: "Seth Walder", handle: "@SethWalder", outletId: "espn", outletName: "ESPN Analytics", category: "analytics", scope: "national", trustTier: 2, credibilityScore: 91 },
  { id: "pff_official", name: "PFF", handle: "@PFF", outletId: "national_film", outletName: "PFF", category: "analytics", scope: "national", trustTier: 2, credibilityScore: 90, aliases: ["pro football focus"] },
  { id: "next_gen_stats", name: "Next Gen Stats", handle: "@NextGenStats", outletId: "nfl_network", outletName: "NFL Next Gen Stats", category: "analytics", scope: "national", trustTier: 1, credibilityScore: 93 },
  { id: "football_insights", name: "Football Insights", handle: "@fball_insights", outletId: "national_film", outletName: "Football Insights", category: "analytics", scope: "national", trustTier: 2, credibilityScore: 88 },
  { id: "jt_osullivan", name: "JT O'Sullivan", handle: "@theqbschool", outletId: "youtube_film", outletName: "The QB School", category: "film_analyst", scope: "national", trustTier: 2, credibilityScore: 92, aliases: ["the qb school", "qb school"], handleAliases: ["@jt_osullivan"] },
  { id: "chase_daniel", name: "Chase Daniel", handle: "@ChaseDaniel", outletId: "youtube_film", outletName: "Chase Daniel Film", category: "film_analyst", scope: "national", trustTier: 2, credibilityScore: 90, aliases: ["chase daniel and bussin' with the boys"] },
  { id: "alex_rollins", name: "Alex Rollins", handle: "@AlexRollinsNFL", outletId: "youtube_film", outletName: "Alex Rollins NFL", category: "film_analyst", scope: "national", trustTier: 2, credibilityScore: 91, aliases: ["alex rollins nfl"] },
  { id: "mike_florio", name: "ProFootballTalk", handle: "@ProFootballTalk", outletId: "nfl_network", outletName: "NBC ProFootballTalk", trustTier: 2, credibilityScore: 88, aliases: ["mike florio", "pft"] },
  { id: "jeff_deeney", name: "Jeff Deeney", handle: "@PFF_Jeff", outletId: "youtube_film", outletName: "49ers Analytics", trustTier: 2, credibilityScore: 89, teamAbbr: "SF" },
  { id: "brad_graham", name: "Brad Graham", handle: "@Graham_SFN", outletId: "youtube_film", outletName: "TheSFNiners", trustTier: 2, credibilityScore: 88, handleAliases: ["@TheSFNiners"], teamAbbr: "SF" },
  { id: "al_sacco", name: "Al Sacco", handle: "@AlSacco49", outletId: "49ers_webzone", outletName: "49ers Webzone", trustTier: 2, credibilityScore: 85, teamAbbr: "SF" },
  { id: "kyle_posey", name: "Kyle Posey", handle: "@KP_Show", outletId: "niners_nation", outletName: "Niners Nation", trustTier: 2, credibilityScore: 89, teamAbbr: "SF" },
  { id: "rohan_chakravarthi", name: "Rohan Chakravarthi", handle: "@RohanChakrav", outletId: "niners_nation", outletName: "Niners Nation", trustTier: 2, credibilityScore: 84, teamAbbr: "SF" },
  { id: "akash_anavarathan", name: "Akash Anavarathan", handle: "@akashanav", outletId: "youtube_film", outletName: "49ers Analytics", trustTier: 2, credibilityScore: 87, teamAbbr: "SF" },
  { id: "steph_sanchez", name: "Steph Sanchez", handle: "@Steph49K", outletId: "youtube_film", outletName: "49ers Know It All", trustTier: 2, credibilityScore: 84, teamAbbr: "SF" },
  { id: "jason_aponte", name: "Jason Aponte", handle: "@JasonAponte2103", outletId: "youtube_film", outletName: "Sprint Right Option", trustTier: 2, credibilityScore: 84, teamAbbr: "SF" },
  { id: "vish_kumaran", name: "Vish Kumaran", handle: "@VishKumaran", outletId: "niners_nation", outletName: "Niners Nation", trustTier: 2, credibilityScore: 84, teamAbbr: "SF" },
  { id: "mina_kimes", name: "Mina Kimes", handle: "@minakimes", outletId: "espn", outletName: "ESPN NFL", trustTier: 2, credibilityScore: 93 },
  { id: "ben_solak", name: "Ben Solak", handle: "@BenjaminSolak", outletId: "espn", outletName: "ESPN NFL", trustTier: 2, credibilityScore: 91 },
  { id: "brett_kollmann", name: "Brett Kollmann", handle: "@BrettKollmann", outletId: "youtube_film", outletName: "The Film Room", trustTier: 2, credibilityScore: 89 },
  // Tier 3: Viable Columnists, Camp & Sideline Observers (lower weight on opinion, full First-Mover elevation on acute injury observations)
  { id: "dieter_kurtenbach", name: "Dieter Kurtenbach", handle: "@dieter", outletId: "bay_area_news", outletName: "Bay Area News Group", trustTier: 3, credibilityScore: 80, handleAliases: ["@dkurtenbach"], teamAbbr: "SF" },
  { id: "larry_krueger", name: "Larry Krueger", handle: "@sportslarryk", outletId: "youtube_film", outletName: "The Krueg Show", trustTier: 3, credibilityScore: 78, handleAliases: ["@sportslarryknbr"], teamAbbr: "SF" },
  { id: "grant_cohn", name: "Grant Cohn", handle: "@grantcohn", outletId: "youtube_film", outletName: "49ers On SI", trustTier: 3, credibilityScore: 76, teamAbbr: "SF" },
  { id: "sam_warren", name: "Sam Warren", handle: "@samwarren83", outletId: "athletic", outletName: "The Athletic", trustTier: 2, credibilityScore: 91, teamAbbr: "SF" },
  { id: "noah_furtado", name: "Noah Furtado", handle: "@bynoahfurtado", outletId: "athletic", outletName: "The Athletic", trustTier: 2, credibilityScore: 91, handleAliases: ["@_noahfurtado"], teamAbbr: "SF" },
  { id: "dane_brugler", name: "Dane Brugler", handle: "@dpbrugler", outletId: "athletic", outletName: "The Athletic Draft", trustTier: 1, credibilityScore: 95 },
  { id: "mel_kiper", name: "Mel Kiper Jr.", aliases: ["Mel Kiper"], handle: "@MelKiperESPN", outletId: "espn", outletName: "ESPN NFL Draft", trustTier: 2, credibilityScore: 88 },
  { id: "daniel_jeremiah", name: "Daniel Jeremiah", handle: "@MoveTheSticks", outletId: "nfl_network", outletName: "NFL Network", trustTier: 1, credibilityScore: 95 },
  { id: "lance_zierlein", name: "Lance Zierlein", handle: "@LanceZierlein", outletId: "nfl_network", outletName: "NFL.com Draft", trustTier: 1, credibilityScore: 93 },
  { id: "todd_archer", name: "Todd Archer", handle: "@toddarcher", outletId: "espn", outletName: "ESPN", trustTier: 1, credibilityScore: 93, teamAbbr: "DAL" },
  { id: "jon_machota", name: "Jon Machota", handle: "@jonmachota", outletId: "athletic", outletName: "The Athletic", trustTier: 2, credibilityScore: 91, teamAbbr: "DAL" },
  { id: "calvin_watkins", name: "Calvin Watkins", handle: "@calvinwatkins", outletId: "national_nfl", outletName: "Dallas Morning News", trustTier: 2, credibilityScore: 89, teamAbbr: "DAL" },
  { id: "tommy_yarrish", name: "Tommy Yarrish", handle: "@tommy_yarrish", outletId: "national_nfl", outletName: "DallasCowboys.com", trustTier: 2, credibilityScore: 89, teamAbbr: "DAL" },
  { id: "patrik_walker", name: "Patrik Walker", handle: "@VoiceOfTheStar", outletId: "national_nfl", outletName: "DallasCowboys.com", trustTier: 2, credibilityScore: 89, teamAbbr: "DAL" },
  { id: "brady_henderson", name: "Brady Henderson", handle: "@BradyHenderson", outletId: "espn", outletName: "ESPN", trustTier: 1, credibilityScore: 92, teamAbbr: "SEA" },
  { id: "gregg_bell", name: "Gregg Bell", handle: "@gbellseattle", outletId: "national_nfl", outletName: "Tacoma News Tribune", trustTier: 2, credibilityScore: 90, teamAbbr: "SEA" },
  { id: "bob_condotta", name: "Bob Condotta", handle: "@bcondotta", outletId: "national_nfl", outletName: "Seattle Times", trustTier: 2, credibilityScore: 90, teamAbbr: "SEA" },
  { id: "michael_shawn_dugar", name: "Michael-Shawn Dugar", handle: "@MikeDugar", outletId: "athletic", outletName: "The Athletic", trustTier: 2, credibilityScore: 90, teamAbbr: "SEA" },
  { id: "jourdan_rodrigue", name: "Jourdan Rodrigue", handle: "@JourdanRodrigue", outletId: "athletic", outletName: "The Athletic", trustTier: 1, credibilityScore: 94, scope: "national" },
  { id: "sarah_barshop", name: "Sarah Barshop", handle: "@sarahbarshop", outletId: "espn", outletName: "ESPN", trustTier: 2, credibilityScore: 90, teamAbbr: "LAR" },
  { id: "gary_klein", name: "Gary Klein", handle: "@LATimesklein", outletId: "national_nfl", outletName: "Los Angeles Times", trustTier: 2, credibilityScore: 90, teamAbbr: "LAR" },
  { id: "stu_jackson", name: "Stu Jackson", handle: "@StuJRams", outletId: "national_nfl", outletName: "TheRams.com", trustTier: 2, credibilityScore: 89, teamAbbr: "LAR" },
  { id: "josh_weinfuss", name: "Josh Weinfuss", handle: "@joshweinfuss", outletId: "espn", outletName: "ESPN", trustTier: 2, credibilityScore: 89, teamAbbr: "ARI" },
  { id: "darren_urban", name: "Darren Urban", handle: "@Cardschatter", outletId: "national_nfl", outletName: "AZCardinals.com", trustTier: 2, credibilityScore: 89, teamAbbr: "ARI" },
  { id: "tyler_drake", name: "Tyler Drake", handle: "@Tdrake4sports", outletId: "national_nfl", outletName: "Arizona Sports", trustTier: 2, credibilityScore: 88, teamAbbr: "ARI" },
  { id: "tashan_reed", name: "Tashan Reed", handle: "@tashanreed", outletId: "national_nfl", outletName: "Washington Post", trustTier: 2, credibilityScore: 90, teamAbbr: "WAS" },
  { id: "vinny_bonsignore", name: "Vinny Bonsignore", handle: "@VinnyBonsignore", outletId: "national_nfl", outletName: "Las Vegas Review-Journal", trustTier: 2, credibilityScore: 89, teamAbbr: "LV" },
  { id: "paul_gutierrez", name: "Paul Gutierrez", handle: "@PGutierrezESPN", outletId: "national_nfl", outletName: "Raiders.com", trustTier: 2, credibilityScore: 89, teamAbbr: "LV" },
  { id: "rob_demovsky", name: "Rob Demovsky", handle: "@RobDemovsky", outletId: "espn", outletName: "ESPN", trustTier: 2, credibilityScore: 90, teamAbbr: "GB" },
  { id: "matt_schneidman", name: "Matt Schneidman", handle: "@mattschneidman", outletId: "athletic", outletName: "The Athletic", trustTier: 2, credibilityScore: 90, teamAbbr: "GB" },
  { id: "courtney_cronin", name: "Courtney Cronin", handle: "@CourtneyRCronin", outletId: "espn", outletName: "ESPN", trustTier: 2, credibilityScore: 91, teamAbbr: "CHI" },
  { id: "colton_pouncy", name: "Colton Pouncy", handle: "@colton_pouncy", outletId: "athletic", outletName: "The Athletic", trustTier: 2, credibilityScore: 90, teamAbbr: "DET" },
  { id: "john_keim", name: "John Keim", handle: "@john_keim", outletId: "espn", outletName: "ESPN", trustTier: 1, credibilityScore: 92, teamAbbr: "WAS" },
  { id: "nicki_jhabvala", name: "Nicki Jhabvala", handle: "@NickiJhabvala", outletId: "athletic", outletName: "The Athletic", trustTier: 2, credibilityScore: 90, teamAbbr: "WAS" },
  { id: "jeff_legwold", name: "Jeff Legwold", handle: "@Jeff_Legwold", outletId: "espn", outletName: "ESPN", trustTier: 2, credibilityScore: 90, teamAbbr: "DEN" },
  { id: "marc_raimondi", name: "Marc Raimondi", handle: "@marcraimondi", outletId: "espn", outletName: "ESPN", trustTier: 2, credibilityScore: 89, teamAbbr: "ATL" },
  { id: "marcel_louis_jacques", name: "Marcel Louis-Jacques", handle: "@Marcel_LJ", outletId: "espn", outletName: "ESPN", trustTier: 2, credibilityScore: 90, teamAbbr: "MIA" }
];
var BY_ID = /* @__PURE__ */ new Map();
var BY_LOWER_NAME = /* @__PURE__ */ new Map();
var BY_LOWER_HANDLE = /* @__PURE__ */ new Map();
var UNIQUE_SURNAME_MAP = /* @__PURE__ */ new Map();
var AMBIGUOUS_SURNAMES = /* @__PURE__ */ new Set([
  "williams",
  "wilson",
  "warren",
  "ryan",
  "sanchez",
  "graham",
  "chan",
  "branch",
  "cohn"
]);
(/* @__PURE__ */ __name((function indexDirectory() {
  const surnameCounts = /* @__PURE__ */ new Map();
  for (const entry of BEAT_REPORTER_DIRECTORY) {
    const cleanHandle = String(entry.handle || "").replace(/^@/, "");
    const enriched = {
      ...entry,
      xUrl: cleanHandle ? `https://x.com/${cleanHandle}` : null,
      profileUrl: entry.profileUrl || (cleanHandle ? `https://x.com/${cleanHandle}` : null),
      trustTierLabel: TRUST_TIER_LABELS[entry.trustTier] || TRUST_TIER_LABELS[2]
    };
    BY_ID.set(enriched.id, enriched);
    BY_LOWER_NAME.set(enriched.name.toLowerCase(), enriched);
    if (cleanHandle) {
      BY_LOWER_HANDLE.set(cleanHandle.toLowerCase(), enriched);
    }
    for (const hal of enriched.handleAliases || []) {
      const cleanAlias = String(hal || "").replace(/^@/, "").trim().toLowerCase();
      if (cleanAlias && !BY_LOWER_HANDLE.has(cleanAlias)) {
        BY_LOWER_HANDLE.set(cleanAlias, enriched);
      }
    }
    for (const al of enriched.aliases || []) {
      BY_LOWER_NAME.set(String(al).toLowerCase(), enriched);
    }
    const parts = enriched.name.trim().split(/\s+/);
    const surname = (parts[parts.length - 1] || "").toLowerCase().replace(/[^a-z]/g, "");
    if (surname.length >= 5) {
      surnameCounts.set(surname, (surnameCounts.get(surname) || 0) + 1);
    }
  }
  for (const entry of BY_ID.values()) {
    const parts = entry.name.trim().split(/\s+/);
    const surname = (parts[parts.length - 1] || "").toLowerCase().replace(/[^a-z]/g, "");
    if (surname.length >= 5 && surnameCounts.get(surname) === 1 && !AMBIGUOUS_SURNAMES.has(surname)) {
      UNIQUE_SURNAME_MAP.set(surname, entry);
    }
  }
}), "indexDirectory"))();

// src/engine/breakingClassifier.js
var BSKY_UTF8_ENCODER = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
var BSKY_UTF8_DECODER = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null;
function extractXEntityInlineLinks(entities = null, card = null) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const pushLink = /* @__PURE__ */ __name((displayText, rawUri) => {
    const safeUrl = sanitizeTweetInlineLinkUrl(rawUri, null);
    if (!safeUrl) return;
    if (/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/[^/]+\/status\/\d+\/(?:photo|video)\//i.test(safeUrl)) return;
    const cleanDisplay = String(displayText || "").trim();
    const key = `${cleanDisplay.toLowerCase()}::${safeUrl}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ text: cleanDisplay, url: safeUrl });
  }, "pushLink");
  const urls = Array.isArray(entities?.urls) ? entities.urls : [];
  for (const u of urls) {
    const target = u?.unwound_url || u?.expanded_url || "";
    if (!target) continue;
    pushLink(u?.display_url || u?.url || "", target);
  }
  const cardUrl = card?.binding_values?.card_url?.string_value || "";
  if (cardUrl) {
    const safeCard = sanitizeTweetInlineLinkUrl(cardUrl, null);
    if (safeCard && !out.some((l) => l.url === safeCard)) {
      pushLink("", safeCard);
    }
  }
  return out.slice(0, 6);
}
__name(extractXEntityInlineLinks, "extractXEntityInlineLinks");
var GAME_DAY_ABOVE_BRIEF_LEAD_MS = 90 * 6e4;

// src/engine/jargonGlossary.js
var PHRASE_ALIASES = [
  ["Effective Cap Space", "effective_cap_space"],
  ["Team Cap Space", "gross_cap_space"],
  ["Gross Cap Space", "gross_cap_space"],
  ["Post-June 1", "post_june_1"],
  ["Pre-June 1", "pre_june_1"],
  ["Prorated Bonus", "prorated_bonus"],
  ["prorated bonuses", "prorated_bonus"],
  ["Option Bonus", "option_bonus"],
  ["Guaranteed Salary", "guaranteed_salary"],
  ["Void Years", "void_years"],
  ["void year", "void_years"],
  ["Dead Money", "dead_money"],
  ["Dead Cap", "dead_money"],
  ["Top-51", "top_51"],
  ["Top 51", "top_51"],
  ["Rich Hill", "rich_hill"],
  ["Monte Carlo", "monte_carlo"],
  ["A- and B-gaps", "a_b_gap"],
  ["A- and B- gaps", "a_b_gap"],
  ["A- and B-gap", "a_b_gap"],
  ["A & B gaps", "a_b_gap"],
  ["A and B gaps", "a_b_gap"],
  ["A/B-gaps", "a_b_gap"],
  ["A/B-gap", "a_b_gap"],
  ["A/B gaps", "a_b_gap"],
  ["A/B gap", "a_b_gap"],
  ["A-gaps", "a_gap"],
  ["A-gap", "a_gap"],
  ["A gap", "a_gap"],
  ["B-gaps", "b_gap"],
  ["B-gap", "b_gap"],
  ["B gap", "b_gap"],
  ["C-gaps", "c_gap"],
  ["C-gap", "c_gap"],
  ["C gap", "c_gap"],
  ["between the numbers", "between_the_numbers"],
  ["outside the numbers", "outside_the_numbers"],
  ["between the hashes", "between_the_hashes"],
  ["honey-hole", "honey_hole"],
  ["honey hole", "honey_hole"],
  ["hole shot", "honey_hole"],
  ["hook/curl linebackers", "hook_curl"],
  ["hook/curl linebacker", "hook_curl"],
  ["hook/curl zones", "hook_curl"],
  ["hook/curl zone", "hook_curl"],
  ["seam & hook zones", "hook_curl"],
  ["hook/curl", "hook_curl"],
  ["hook-to-curl", "hook_curl"],
  ["middle-hook", "hook_curl"],
  ["hook zones", "hook_curl"],
  ["hook zone", "hook_curl"],
  ["curl/flat defenders", "curl_flat"],
  ["curl/flat defender", "curl_flat"],
  ["curl/flat zones", "curl_flat"],
  ["curl/flat zone", "curl_flat"],
  ["curl/flat", "curl_flat"],
  ["curl-to-flat", "curl_flat"],
  ["choice/dagger concepts", "choice_dagger"],
  ["choice/dagger", "choice_dagger"],
  ["choice & dagger", "choice_dagger"],
  ["choice routes", "choice_route"],
  ["choice route", "choice_route"],
  ["option routes", "choice_route"],
  ["option route", "choice_route"],
  ["option-route", "choice_route"],
  ["dagger concepts", "dagger"],
  ["dagger concept", "dagger"],
  ["dagger route", "dagger"],
  ["dagger", "dagger"],
  ["pin-and-pull", "pin_and_pull"],
  ["pin-and-pul", "pin_and_pull"],
  ["pin & pull", "pin_and_pull"],
  ["GT counter", "counter"],
  ["GH counter", "counter"],
  ["counter run", "counter"],
  ["counter", "counter"],
  ["gap-scheme", "gap_scheme"],
  ["gap schemes", "gap_scheme"],
  ["gap scheme", "gap_scheme"],
  ["Tampa-2", "tampa_2"],
  ["Tampa 2", "tampa_2"],
  ["Cover 4 Quarters", "quarters"],
  ["Cover 4/6", "cover_6"],
  ["Cover 6", "cover_6"],
  ["Cover-6", "cover_6"],
  ["Cover 2", "cover_2"],
  ["Cover-2", "cover_2"],
  ["Cover-3 Buzz", "robber"],
  ["Robber", "robber"],
  ["cloud-trap", "cloud_trap"],
  ["Cover-2 Trap", "cloud_trap"],
  ["trap coverage", "cloud_trap"],
  ["spot-drop zone", "spot_drop"],
  ["spot-drop", "spot_drop"],
  ["landmark drops", "spot_drop"],
  ["pattern-match", "pattern_match"],
  ["match Quarters", "pattern_match"],
  ["split-safety rotations", "split_safety"],
  ["split-safety", "split_safety"],
  ["condensed splits", "condensed_splits"],
  ["condenses splits", "condensed_splits"],
  ["reduced splits", "condensed_splits"],
  ["combo-blocks", "combo_block"],
  ["combo-block", "combo_block"],
  ["combo blocks", "combo_block"],
  ["combo block", "combo_block"],
  ["double-teams", "combo_block"],
  ["double-team", "combo_block"],
  ["slide protection", "slide_protection"],
  ["half-slide", "slide_protection"],
  ["check-release", "check_release"],
  ["chip releases", "check_release"],
  ["chip release", "check_release"],
  ["play-action chips", "check_release"],
  ["high-low conflict", "high_low"],
  ["high-low", "high_low"],
  ["seam/over routes", "seam_over"],
  ["seam/over", "seam_over"],
  ["deep over", "seam_over"],
  ["over routes", "seam_over"],
  ["over route", "seam_over"],
  ["seam routes", "seam_over"],
  ["seam route", "seam_over"],
  ["angle/Texas routes", "texas_route"],
  ["angle/Texas", "texas_route"],
  ["Texas routes", "texas_route"],
  ["Texas-route", "texas_route"],
  ["Texas route", "texas_route"],
  ["angle routes", "texas_route"],
  ["angle route", "texas_route"],
  ["back-shoulder fades", "back_shoulder"],
  ["back-shoulder fade", "back_shoulder"],
  ["back-shoulder", "back_shoulder"],
  ["top of the stem", "route_stem"],
  ["route stem", "route_stem"],
  ["bracket coverage", "bracket_coverage"],
  ["brackets", "bracket_coverage"],
  ["sight adjustments", "hot_read"],
  ["sight adjustment", "hot_read"],
  ["sight adjust", "hot_read"],
  ["hot read", "hot_read"],
  ["four-man rush", "four_man_rush"],
  ["4-man rush", "four_man_rush"],
  ["light boxes", "box_count"],
  ["light box", "box_count"],
  ["stacked box", "box_count"],
  ["8-man box", "box_count"],
  ["All-22", "all_22"],
  ["simulated pressure", "sim_pressure"],
  ["sim pressures", "sim_pressure"],
  ["sim pressure", "sim_pressure"],
  ["outside-zone", "outside_zone"],
  ["outside zone", "outside_zone"],
  ["wide-zone", "outside_zone"],
  ["wide zone", "outside_zone"],
  ["inside-zone", "inside_zone"],
  ["inside zone", "inside_zone"],
  ["jet motion", "jet_motion"],
  ["orbit motion", "orbit_motion"],
  ["play-action", "play_action"],
  ["play action", "play_action"],
  ["naked boot", "boot"],
  ["bootleg", "boot"],
  ["boot flood", "boot"],
  ["12/21 red-zone personnel", "personnel_multi"],
  ["12/21 personnel", "personnel_multi"],
  ["21/11-personnel", "personnel_multi"],
  ["12/21", "personnel_multi"],
  ["21 personnel", "personnel_21"],
  ["21-personnel", "personnel_21"],
  ["21 Pers", "personnel_21"],
  ["13 personnel", "personnel_13"],
  ["13-personnel", "personnel_13"],
  ["12 personnel", "personnel_12"],
  ["12-personnel", "personnel_12"],
  ["11 personnel", "personnel_11"],
  ["11-personnel", "personnel_11"],
  ["11 Pers", "personnel_11"],
  ["22 personnel", "personnel_22"],
  ["22-personnel", "personnel_22"],
  ["Nickel 4-2-5", "nickel_4_2_5"],
  ["4-2-5", "nickel_4_2_5"],
  ["Base 4-3", "base_4_3"],
  ["NICKEL CB", "nickel_cb"],
  ["Nickel CB", "nickel_cb"],
  ["WILL LB", "will_lb"],
  ["MIKE LB", "mike_lb"],
  ["SAM LB", "sam_lb"],
  ["SLWR", "slot_wr"],
  ["Wide-9", "wide_9"],
  ["Wide 9", "wide_9"],
  ["1/2i-technique", "one_two_i"],
  ["1/2i-tech", "one_two_i"],
  ["1/2i", "one_two_i"],
  ["3-technique", "three_tech"],
  ["3-tech", "three_tech"],
  ["1-technique", "one_tech"],
  ["1-tech", "one_tech"],
  ["2i-technique", "two_i"],
  ["2i-tech", "two_i"],
  ["2i", "two_i"],
  ["T-E stunts", "stunt"],
  ["T-E stunt", "stunt"],
  ["E-T stunts", "stunt"],
  ["E-T stunt", "stunt"],
  ["stunts", "stunt"],
  ["stunt", "stunt"],
  ["chip help", "chip"],
  ["Cover 3", "cover_3"],
  ["Cover-3", "cover_3"],
  ["Cover 4", "quarters"],
  ["Cover-4", "quarters"],
  ["Quarters", "quarters"],
  ["two-high shells", "two_high"],
  ["two-high shell", "two_high"],
  ["two-high", "two_high"],
  ["2-high", "two_high"],
  ["single-high", "single_high"],
  ["1-high", "single_high"],
  ["press-zone", "press_zone"],
  ["big nickel", "nickel"],
  ["nickel packages", "nickel"],
  ["nickel", "nickel"],
  ["dime packages", "dime"],
  ["EPA/play", "epa"],
  ["EPA/db", "epa"],
  ["EPA/gm", "epa"],
  ["EPA", "epa"],
  ["CPOE", "cpoe"],
  ["Total QBR", "qbr"],
  ["QBR", "qbr"],
  ["WOPR", "wopr"],
  ["RACR", "racr"],
  ["RYOE/Att", "ryoe"],
  ["RYOE/att", "ryoe"],
  ["RYOE", "ryoe"],
  ["DADOT", "dadot"],
  ["YPRR", "yprr"],
  ["PBWR", "pbwr"],
  ["RSWR", "rswr"],
  ["SOV", "sov"],
  ["SOS", "sos"],
  ["Article 13", "article_13"],
  ["concussion protocol", "concussion_protocol"],
  ["YAC", "yac"],
  ["RAS", "ras"],
  ["TFL", "tfl"],
  ["UDFAs", "udfa"],
  ["UDFA", "udfa"],
  ["21-day practice window", "ir"],
  ["21-day return window", "ir"],
  ["Injured Reserve", "ir"],
  ["game-time decision", "gtd"],
  ["GTD", "gtd"],
  ["DNP", "dnp"],
  ["LP", "lp"],
  ["FP", "fp"],
  ["NIR", "nir"],
  ["PUP", "pup"],
  ["Duo", "duo"],
  ["Explosive Plays", "explosive_plays"],
  ["Sacks Allowed Rate", "sack_rate"],
  ["Net Yards / Pass Att", "ny_pa"],
  ["Def. Takeaways", "takeaways"],
  ["Mint front", "mint_front"],
  ["Tite front", "mint_front"],
  ["Cover 0", "cover_0"],
  ["Zero blitz", "cover_0"],
  ["creeper pressure", "creeper"],
  ["creeper blitz", "creeper"],
  ["Mesh concept", "mesh_concept"],
  ["RPO", "rpo"]
];
var SORTED_ALIASES = [...PHRASE_ALIASES].sort((a, b) => b[0].length - a[0].length);
var ALIAS_TO_KEY = new Map(SORTED_ALIASES.map(([p, k]) => [p.toLowerCase(), k]));
var ALIAS_CANONICAL_BY_LOWER = new Map(SORTED_ALIASES.map(([p]) => [p.toLowerCase(), p]));
function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
__name(escapeRegex, "escapeRegex");
var JARGON_REGEX = new RegExp(
  `(?<![A-Za-z0-9_])(${SORTED_ALIASES.map(([p]) => escapeRegex(p)).join("|")})(?![A-Za-z0-9_])`,
  "gi"
);

// src/engine/digestExperienceEngine.js
function parseIso8601DurationToSeconds(iso = "") {
  const s = String(iso || "").trim().toUpperCase();
  const m = s.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/);
  if (!m) return 0;
  const hrs = Number(m[1] || 0);
  const mins = Number(m[2] || 0);
  const secs = Math.round(Number(m[3] || 0));
  const total = hrs * 3600 + mins * 60 + secs;
  return Number.isFinite(total) && total > 0 ? total : 0;
}
__name(parseIso8601DurationToSeconds, "parseIso8601DurationToSeconds");
function formatVideoDurationDisplay(rawDuration) {
  if (rawDuration === null || rawDuration === void 0) return "";
  if (typeof rawDuration === "number") {
    if (!Number.isFinite(rawDuration) || rawDuration < 1) return "";
    const total = Math.round(rawDuration);
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor(total % 3600 / 60);
    const secs = total % 60;
    return hrs > 0 ? `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}` : `${mins}:${String(secs).padStart(2, "0")}`;
  }
  const s = String(rawDuration).trim();
  if (!s || /^(?:0|0:00|00:00|0:00:00|video|clip|gif|n\/a|tbd|—|-)$/i.test(s)) return "";
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    return formatVideoDurationDisplay(Number(s));
  }
  if (/^PT/i.test(s)) {
    const secs = parseIso8601DurationToSeconds(s);
    return secs > 0 ? formatVideoDurationDisplay(secs) : "";
  }
  const hms = s.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
  if (hms) {
    const h = Number(hms[1]);
    const m = Number(hms[2]);
    const sec = Number(hms[3]);
    if (h === 0 && m === 0 && sec === 0) return "";
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
  }
  const ms = s.match(/^(\d{1,3}):(\d{2})$/);
  if (ms) {
    const m = Number(ms[1]);
    const sec = Number(ms[2]);
    if (m === 0 && sec === 0) return "";
    if (m >= 60) {
      return formatVideoDurationDisplay(m * 60 + sec);
    }
    return `${m}:${String(sec).padStart(2, "0")}`;
  }
  return "";
}
__name(formatVideoDurationDisplay, "formatVideoDurationDisplay");

// src/engine/injuryProbabilityModel.js
var CURATED_49ERS_PLAYER_PRIORS = {
  "Trent Williams": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed", "Thu"],
    questionablePlayRate: 0.86,
    acuteAnklePlayRate: 0.56,
    chronicParts: ["ankle"],
    archetypeNote: "Habitual Wed/Thu veteran rest; suits up at ~98% when NIR-Rest, but historically cautious with acute high/low ankle sprains."
  },
  "George Kittle": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.89,
    chronicParts: ["ribs", "hamstring", "groin"],
    archetypeNote: 'Elite "plays through Questionable" toughness prior (89% career active rate when tagged Questionable/LP).'
  },
  "Fred Warner": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.96,
    chronicParts: [],
    archetypeNote: "Ironman prior \u2014 has played through fractured ankle/foot tags; missed almost zero games due to Questionable tags."
  },
  "Nick Bosa": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.85,
    chronicParts: ["hip", "oblique", "groin"],
    archetypeNote: "Regularly takes lighter Wednesday load; high active conversion once cleared for Thursday/Friday pass-rush reps."
  },
  "Christian McCaffrey": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.82,
    chronicParts: ["calf", "achilles", "oblique"],
    archetypeNote: "Scheduled Wednesday maintenance workload; high vigilance on calf/Achilles tightness."
  },
  "DeForest Buckner": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.91,
    chronicParts: ["back", "ankle"],
    archetypeNote: "Veteran interior ironman; routinely logs Wednesday veteran rest and plays heavy snap shares on Sunday."
  },
  "Brock Purdy": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.88,
    chronicParts: ["shoulder", "elbow"],
    archetypeNote: "High availability prior; rarely misses starts if throwing full velocity by Thursday."
  },
  "Kyle Juszczyk": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.95,
    chronicParts: [],
    archetypeNote: "Extreme durability prior; routinely plays through hand/finger/shoulder tags."
  },
  "Deommodore Lenoir": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.92,
    chronicParts: [],
    archetypeNote: "High snap durability across boundary and slot corner alignments."
  },
  "Brandon Aiyuk": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.72,
    chronicParts: ["knee"],
    archetypeNote: "Multi-ligament knee recovery + roster/contract reinstatement holdout status."
  },
  "Ricky Pearsall": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.76,
    chronicParts: ["hamstring", "shoulder"],
    archetypeNote: "Speed receiver profile; requires Friday high-speed GPS clearance on soft-tissue tags."
  },
  "Jauan Jennings": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.81,
    chronicParts: ["hip", "ankle"],
    archetypeNote: "Physical blocker/slot receiver who frequently plays through mid-week Limited tags."
  },
  "Mike Evans": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.84,
    chronicParts: ["hamstring", "calf", "achilles"],
    archetypeNote: "Veteran X-receiver toughness prior; routinely manages Wednesday reps but requires soft-tissue/Achilles sprint clearance."
  },
  "Deebo Samuel Sr.": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.79,
    chronicParts: ["hamstring", "shoulder", "calf", "rib"],
    archetypeNote: "High-contact YAC style; plays through upper-body pain tags (~86%) with extra caution on lower-body soft tissue."
  },
  "Osa Odighizuwa": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.91,
    chronicParts: [],
    archetypeNote: "Durable interior 3-technique with high consecutive-start track record."
  },
  "Mykel Williams": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.83,
    chronicParts: ["ankle"],
    archetypeNote: "Power edge defender; steady active conversion when logging Thursday/Friday individual pass-rush periods."
  }
};
var CURATED_OPPONENT_PLAYER_PRIORS = {
  "Maxx Crosby": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.95,
    chronicParts: ["knee", "ankle"],
    archetypeNote: "Legendary NFL ironman prior (~95% active on Questionable tags); routinely plays 95%+ defensive snaps through knee/ankle maintenance."
  },
  "Kolton Miller": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.85,
    chronicParts: ["shoulder", "ankle"],
    archetypeNote: "Veteran blindside tackle; frequently utilizes Wednesday maintenance reps and converts Friday LP sessions."
  },
  "Brock Bowers": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.9,
    chronicParts: [],
    archetypeNote: "High-snap focal-point tight end with high active conversion on minor mid-week tags."
  },
  "Kirk Cousins": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.9,
    chronicParts: ["achilles", "rib"],
    archetypeNote: "High career pocket durability prior; rarely misses starts outside major structural injury."
  },
  "Christian Wilkins": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.84,
    chronicParts: ["foot"],
    archetypeNote: "High-motor interior defender; foot/Jones-fracture history warrants careful late-week load monitoring."
  },
  "Tyler Linderbaum": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.89,
    chronicParts: ["neck", "ankle"],
    archetypeNote: "Durable zone-scheme center with strong active conversion when practicing Friday."
  },
  "Dak Prescott": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.87,
    chronicParts: ["hamstring", "ankle", "calf"],
    archetypeNote: "Veteran franchise QB; plays through upper-extremity soreness while lower-body soft-tissue tags carry elevated caution."
  },
  "CeeDee Lamb": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.9,
    chronicParts: ["shoulder", "ankle"],
    archetypeNote: "High-volume alpha WR with strong track record of suiting up through Questionable/LP tags."
  },
  "Micah Parsons": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.91,
    chronicParts: ["ankle"],
    archetypeNote: "Explosive pass rusher who regularly manages mid-week reps and plays high-leverage third-down snaps."
  },
  "Matthew Stafford": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.93,
    chronicParts: ["back", "thumb", "rib"],
    archetypeNote: "Elite QB pain-tolerance prior; historically plays through rib, thumb, and back Questionable tags."
  },
  "Puka Nacua": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.85,
    chronicParts: ["knee"],
    archetypeNote: "Physical contested-catch WR; plays through minor knee/shoulder tags once cleared for Friday reps."
  },
  "Devon Witherspoon": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.88,
    chronicParts: ["hip"],
    archetypeNote: "High-energy nickel/boundary DB with strong Questionable-to-Active conversion."
  },
  "Jaxon Smith-Njigba": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.88,
    chronicParts: ["wrist"],
    archetypeNote: "Durable slot/Z separator with reliable weekly availability."
  },
  "Trey McBride": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.91,
    chronicParts: ["rib"],
    archetypeNote: "Tough inline/move TE who consistently converts Limited weeks into heavy Sunday snap shares."
  },
  "Kyler Murray": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.83,
    chronicParts: ["knee", "hamstring", "ankle"],
    archetypeNote: "Dual-threat QB; rushing workload can be scaled when managing lower-extremity tags."
  },
  "Jared Goff": {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.94,
    chronicParts: [],
    archetypeNote: "Pocket ironman QB with elite consecutive-start availability."
  },
  "Amon-Ra St. Brown": {
    isVeteranRestHabitual: true,
    usualRestDays: ["Wed"],
    questionablePlayRate: 0.93,
    chronicParts: ["ankle", "oblique"],
    archetypeNote: "Elite slot toughness prior; frequently rests Wednesday and plays full snap count Sunday."
  }
};
var CURATED_NFL_PLAYER_PRIORS = {
  ...CURATED_OPPONENT_PLAYER_PRIORS,
  ...CURATED_49ERS_PLAYER_PRIORS
};
function collapseInitialDots(raw = "") {
  return String(raw || "").replace(/\b([A-Za-z])\.\s*([A-Za-z])\.(?=\s|$|[^A-Za-z])/g, "$1$2").replace(/\b([A-Za-z])\.(?=\s+[A-Za-z]\b)/g, "$1");
}
__name(collapseInitialDots, "collapseInitialDots");
var CURATED_PRIOR_PLAYER_NAMES = Object.keys(CURATED_NFL_PLAYER_PRIORS);
var ET_CALENDAR_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});
var PT_WEEKDAY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});
var PRACTICE_DAY_WORD_SRC = "mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?";
var GAME_DAY_REF_MASK_RE = new RegExp(
  `\\b(?:${PRACTICE_DAY_WORD_SRC})(?:['\u2019]s)?\\s+(?:win|loss|tie|game|contest|matchup|showdown|bout|opener|finale|clash|meeting|victory|defeat|tilt)\\b`,
  "gi"
);
var SPECULATIVE_OR_FUTURE_PRACTICE_GUARD_RE = new RegExp(
  [
    `\\bassuming\\b`,
    `\\bideally\\b`,
    `\\bif\\s+(?:he|she|they|[a-z'.-]{2,20})(?:['\u2019](?:s|re|d|ll))?\\s+(?:is|are|can|cannot|can['\u2019]?t|could|couldn['\u2019]?t|does|doesn['\u2019]?t|do|don['\u2019]?t|isn['\u2019]?t|aren['\u2019]?t|won['\u2019]?t|manages?|logs?|practices?|participates?|gets?|remains?|upgrades?|returns?|turns?|fails?|able|unable)\\b`,
    `\\bif\\s+(?:he['\u2019]s|she['\u2019]s|they['\u2019]re)\\b`,
    `\\bwhether\\s+(?:he|she|they|[a-z'.-]{2,20})\\b`,
    `\\bunless\\s+(?:he|she|they|[a-z'.-]{2,20})\\b`,
    `\\bprovided\\s+(?:that\\s+)?(?:he|she|they)\\b`,
    `\\bbarring\\s+a\\s+setback\\b`,
    `\\b(?:contingent|dependent|depends?|hinges?|hinging|reliant|relies?)\\s+(?:up)?on\\b`,
    `\\bat\\s+least\\s+a\\s+(?:limited|full)\\b`,
    `(?:\\b(?:is|are|be|being)|['\u2019](?:s|re))\\s+able\\s+to\\s+(?:log|practice|participate|upgrade|return|get|turn\\s+in)\\b`,
    `\\bthere['\u2019]?s\\s+a\\s+chance\\b`,
    `\\b(?:one\\s+more|final|last|another|a)\\s+chance\\s+(?:(?:${PRACTICE_DAY_WORD_SRC}|today)\\s+)?to\\s+(?:log|practice|participate|upgrade|be\\s+(?:a\\s+)?(?:limited|full)|turn\\s+in|return)\\b`,
    `\\bchance\\s+(?:to|of|at|he|she|they)\\b`,
    `\\bopportunit(?:y|ies)\\s+to\\b`,
    `\\b(?:unlikely|likely)\\s+to\\s+(?:participate\\s+in\\s+|be\\b[^.;]{0,40}\\b)?(?:practice|participant|limited|full)\\b`,
    `\\b(?:appears?|seems?)\\s+(?:unlikely|likely)\\s+to\\s+be\\b`,
    `\\b(?:anything|nothing)\\s+more\\s+than\\s+a\\s+(?:limited|full)\\b`,
    `\\bmore\\s+than\\s+a\\s+(?:limited|full)\\b`,
    `\\bhoping\\s+to\\s+(?:be|log|practice|participate|upgrade|get|return)\\b`,
    `\\bhope(?:s|ful)?\\s+to\\b`,
    `\\bhope(?:s|ful)?\\b[^.;]{0,55}\\bpractice\\b`,
    `\\bexpect(?:s|ed|ing)?\\s+to\\s+(?:be|log|practice|participate|upgrade|return|miss|sit\\s+out)\\b`,
    `\\bexpect(?:s|ed|ing)?\\b[^.;]{0,55}\\b(?:back|at|to)\\s+practice\\b`,
    `\\b(?:projected|slated|scheduled|in\\s+line|poised|looking|aiming|trying)\\s+to\\b`,
    `\\bplan(?:s|ning)?\\s+to\\s+(?:practice|open|participate|log|upgrade)\\b`,
    `\\b(?:needs?|has|have|must|required)\\s+to\\s+(?:log|practice|participate|upgrade|be\\s+(?:a\\s+)?(?:limited|full)|turn\\s+in|get\\s+(?:a\\s+)?(?:limited|full)|return\\s+to\\s+(?:limited|full|practice))\\b`,
    `(?:\\bwill|\\bwon['\u2019]?t|[a-z]['\u2019]ll)\\s+(?:(?:still|likely|probably|presumably|also|potentially|almost\\s+certainly)\\s+){0,3}(?:(?:need|have)\\s+to\\s+)?(?:practice|participate|be\\s+(?:a\\s+)?(?:limited|full|able)|log\\b|upgrade\\b|return\\b|turn\\s+in\\b|get\\s+(?:a|in|on|back)\\b|not\\s+practice|miss\\b|sit\\s+out\\b)`,
    `\\b(?:could|might|may|would|should)\\s+(?:(?:still|likely|probably|potentially|need\\s+to|have\\s+to|be\\s+able\\s+to)\\s+){0,3}(?:be\\s+(?:a\\s+)?(?:limited|full|able|contingent)|log\\b|practice\\b|participate\\b|upgrade\\b|return\\s+to\\b|turn\\s+in\\b|miss\\b|sit\\s+out\\b)`,
    `\\b(?:full|limited)\\s+(?:practice|session|participation|participant)(?:\\s+(?:on\\s+|in\\s+)?(?:${PRACTICE_DAY_WORD_SRC}))?\\s+(?:would|could|should|might|may)\\b`,
    `\\b(?:would|could|should|might|may)\\b[^.;]{0,75}\\bby\\s+(?:logging|turning\\s+in|practicing|participating|upgrading|being)\\b`,
    `\\bby\\s+(?:logging|turning\\s+in|practicing|participating|upgrading)\\s+(?:a\\s+|an\\s+|to\\s+)?(?:full|limited)\\b`,
    `\\bshould\\s+(?:give|provide|shed)\\b[^.;]{0,55}\\b(?:report|context|insight)\\b`,
    `\\bworth\\s+(?:keeping\\s+an\\s+eye|monitoring)\\b[^.;]{0,65}\\bpractice\\b`
  ].join("|"),
  "i"
);

// src/engine/gameDayRosterEngine.js
var GAME_DAY_INACTIVES_LEAD_MS = 90 * 6e4;
var MAX_LIVE_GAME_DURATION_MS = 5.25 * 36e5;
var MAX_EXTENDED_LIVE_GAME_DURATION_MS = 10 * 36e5;
function normalizeLookupName(name = "") {
  const clean = sanitizePlayerDisplayName(name);
  return clean.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z0-9]/g, "");
}
__name(normalizeLookupName, "normalizeLookupName");
var PT_PARTS_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});
var PLAYER_MATCH_REGEX_CACHE = /* @__PURE__ */ new Map();
function getCachedPlayerRegex(cleanEscapedName) {
  let rx = PLAYER_MATCH_REGEX_CACHE.get(cleanEscapedName);
  if (!rx) {
    if (PLAYER_MATCH_REGEX_CACHE.size >= 512) {
      PLAYER_MATCH_REGEX_CACHE.clear();
    }
    rx = new RegExp(`\\b${cleanEscapedName}\\b`, "i");
    PLAYER_MATCH_REGEX_CACHE.set(cleanEscapedName, rx);
  }
  return rx;
}
__name(getCachedPlayerRegex, "getCachedPlayerRegex");
var NFL_TEAM_OFFICIAL_RSS_URLS = {
  ARI: "https://www.azcardinals.com/rss/news",
  ATL: "https://www.atlantafalcons.com/rss/news",
  BAL: "https://www.baltimoreravens.com/rss/news",
  BUF: "https://www.buffalobills.com/rss/news",
  CAR: "https://www.panthers.com/rss/news",
  CHI: "https://www.chicagobears.com/rss/news",
  CIN: "https://www.bengals.com/rss/news",
  CLE: "https://www.clevelandbrowns.com/rss/news",
  DAL: "https://www.dallascowboys.com/rss/news",
  DEN: "https://www.denverbroncos.com/rss/news",
  DET: "https://www.detroitlions.com/rss/news",
  GB: "https://www.packers.com/rss/news",
  HOU: "https://www.houstontexans.com/rss/news",
  IND: "https://www.colts.com/rss/news",
  JAX: "https://www.jaguars.com/rss/news",
  JAC: "https://www.jaguars.com/rss/news",
  KC: "https://www.chiefs.com/rss/news",
  LAC: "https://www.chargers.com/rss/news",
  LAR: "https://www.therams.com/rss/news",
  LA: "https://www.therams.com/rss/news",
  LV: "https://www.raiders.com/rss/news",
  MIA: "https://www.miamidolphins.com/rss/news",
  MIN: "https://www.vikings.com/rss/news",
  NE: "https://www.patriots.com/rss/news",
  NO: "https://www.neworleanssaints.com/rss/news",
  NYG: "https://www.giants.com/rss/news",
  NYJ: "https://www.newyorkjets.com/rss/news",
  PHI: "https://www.philadelphiaeagles.com/rss/news",
  PIT: "https://www.steelers.com/rss/news",
  SEA: "https://www.seahawks.com/rss/news",
  SF: "https://www.49ers.com/rss/news",
  TB: "https://www.buccaneers.com/rss/news",
  TEN: "https://www.tennesseetitans.com/rss/news",
  WAS: "https://www.commanders.com/rss/news",
  WSH: "https://www.commanders.com/rss/news"
};
var ESPN_NFL_TEAM_IDS = {
  ARI: 22,
  ATL: 1,
  BAL: 33,
  BUF: 2,
  CAR: 29,
  CHI: 3,
  CIN: 4,
  CLE: 5,
  DAL: 6,
  DEN: 7,
  DET: 8,
  GB: 9,
  HOU: 34,
  IND: 11,
  JAX: 30,
  JAC: 30,
  KC: 12,
  LAC: 24,
  LAR: 14,
  LA: 14,
  LV: 13,
  MIA: 15,
  MIN: 16,
  NE: 17,
  NO: 18,
  NYG: 19,
  NYJ: 20,
  PHI: 21,
  PIT: 23,
  SEA: 26,
  SF: 25,
  TB: 27,
  TEN: 10,
  WAS: 28,
  WSH: 28
};
function normalizeCanonicalTeamAbbr(abbr = "") {
  const up = String(abbr || "").trim().toUpperCase();
  if (up === "WSH") return "WAS";
  if (up === "LA") return "LAR";
  if (up === "JAC") return "JAX";
  return up;
}
__name(normalizeCanonicalTeamAbbr, "normalizeCanonicalTeamAbbr");
function decodeHtmlEntitiesBasic(str = "") {
  return decodeHtmlEntities(String(str || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"));
}
__name(decodeHtmlEntitiesBasic, "decodeHtmlEntitiesBasic");
var AMBIGUOUS_COMMON_SURNAMES = /* @__PURE__ */ new Set([
  "baker",
  "ball",
  "banks",
  "bates",
  "bell",
  "best",
  "black",
  "brooks",
  "brown",
  "burns",
  "bush",
  "chase",
  "cook",
  "cross",
  "fields",
  "ford",
  "grant",
  "gray",
  "green",
  "hall",
  "hardy",
  "hayes",
  "henry",
  "hill",
  "hooks",
  "house",
  "hunt",
  "jones",
  "kelly",
  "king",
  "lewis",
  "long",
  "love",
  "lowe",
  "mason",
  "miles",
  "moore",
  "moss",
  "nash",
  "neal",
  "pace",
  "page",
  "parks",
  "payne",
  "perry",
  "pierce",
  "price",
  "quick",
  "ray",
  "reed",
  "rice",
  "rivers",
  "ross",
  "rush",
  "scott",
  "sharp",
  "short",
  "sims",
  "small",
  "smart",
  "smith",
  "snow",
  "sparks",
  "speed",
  "steel",
  "stone",
  "strong",
  "sweet",
  "swift",
  "taylor",
  "thomas",
  "walker",
  "ward",
  "watts",
  "webb",
  "wells",
  "west",
  "white",
  "wills",
  "wilson",
  "winters",
  "wise",
  "wolf",
  "wood",
  "woods",
  "wright",
  "young"
]);
var NFL_TEAM_NICKNAME_MAP = {
  ARI: ["cardinals", "arizona"],
  ATL: ["falcons", "atlanta"],
  BAL: ["ravens", "baltimore"],
  BUF: ["bills", "buffalo"],
  CAR: ["panthers", "carolina"],
  CHI: ["bears", "chicago"],
  CIN: ["bengals", "cincinnati"],
  CLE: ["browns", "cleveland"],
  DAL: ["cowboys", "dallas"],
  DEN: ["broncos", "denver"],
  DET: ["lions", "detroit"],
  GB: ["packers", "green bay"],
  HOU: ["texans", "houston"],
  IND: ["colts", "indianapolis"],
  JAX: ["jaguars", "jags", "jacksonville"],
  KC: ["chiefs", "kansas city"],
  LAC: ["chargers", "la chargers", "los angeles chargers"],
  LAR: ["rams", "la rams", "los angeles rams"],
  LV: ["raiders", "las vegas"],
  MIA: ["dolphins", "miami"],
  MIN: ["vikings", "minnesota"],
  NE: ["patriots", "pats", "new england"],
  NO: ["saints", "new orleans"],
  NYG: ["giants", "ny giants", "new york giants"],
  NYJ: ["jets", "ny jets", "new york jets"],
  PHI: ["eagles", "philadelphia"],
  PIT: ["steelers", "pittsburgh"],
  SEA: ["seahawks", "seattle"],
  SF: ["49ers", "niners", "san francisco"],
  TB: ["buccaneers", "bucs", "tampa bay"],
  TEN: ["titans", "tennessee"],
  WAS: ["commanders", "washington"]
};
var FULL_POS_TO_ABBR = {
  quarterback: "QB",
  "running back": "RB",
  fullback: "FB",
  "wide receiver": "WR",
  "tight end": "TE",
  "offensive lineman": "OL",
  "offensive tackle": "OT",
  tackle: "OT",
  "offensive guard": "OG",
  guard: "OG",
  center: "C",
  "defensive lineman": "DL",
  "defensive end": "DE",
  "defensive tackle": "DT",
  "nose tackle": "NT",
  "edge rusher": "EDGE",
  edge: "EDGE",
  linebacker: "LB",
  "inside linebacker": "ILB",
  "outside linebacker": "OLB",
  cornerback: "CB",
  "defensive back": "DB",
  safety: "S",
  "free safety": "FS",
  "strong safety": "SS",
  kicker: "K",
  punter: "P",
  "long snapper": "LS"
};
function maskAbbreviationsForClauseSplit(text = "") {
  return String(text || "").replace(/\b(vs|jr|sr|st|dr|mr|no)\./gi, "$1").replace(/\b([A-Z])\.([A-Z])\./g, "$1$2");
}
__name(maskAbbreviationsForClauseSplit, "maskAbbreviationsForClauseSplit");
function splitTextIntoGameDayClauses(text = "") {
  const masked = maskAbbreviationsForClauseSplit(text);
  return masked.split(/[.;!\n]+|\b(?:while|whereas|but|however|meanwhile)\b/i).map((c) => c.replace(/\u0001/g, ".").trim()).filter(Boolean);
}
__name(splitTextIntoGameDayClauses, "splitTextIntoGameDayClauses");
function buildCandidateMatchers(candidatePlayers = []) {
  const seenKeys = /* @__PURE__ */ new Set();
  const surnameCounts = /* @__PURE__ */ new Map();
  const rawEntries = [];
  for (const p of candidatePlayers || []) {
    const name = String(p?.name || p?.fullName || p?.displayName || "").trim();
    const key = normalizeLookupName(name);
    if (!key || name.length < 4 || seenKeys.has(key)) continue;
    seenKeys.add(key);
    const stripped = name.replace(/\b(Jr\.?|Sr\.?|II|III|IV|V)\b\.?/gi, "").trim();
    const parts = stripped.split(/\s+/).filter(Boolean);
    const firstName = parts[0] || "";
    const lastName = parts.length >= 2 ? parts[parts.length - 1] : "";
    const lastLower = lastName.toLowerCase();
    if (lastLower) {
      surnameCounts.set(lastLower, (surnameCounts.get(lastLower) || 0) + 1);
    }
    rawEntries.push({ p, name, key, stripped, firstName, lastName, lastLower });
  }
  const matchers = [];
  for (const { p, name, key, stripped, firstName, lastName, lastLower } of rawEntries) {
    const collapsed = collapseInitialDots(stripped);
    const dottedInitials = stripped.replace(/\b([A-Z])([A-Z])\b/g, "$1.$2.");
    const variants = [...new Set([name, stripped, collapsed, dottedInitials].filter((s) => s && s.length >= 4))].map(
      (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")
    );
    if (variants.length > 0) {
      const canUseUniqueSurname = Boolean(lastName) && lastName.length >= 5 && (surnameCounts.get(lastLower) || 0) === 1 && !AMBIGUOUS_COMMON_SURNAMES.has(lastLower);
      const surnameEsc = canUseUniqueSurname ? lastName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "";
      const anySurnameEsc = Boolean(lastName) && lastName.length >= 4 && (surnameCounts.get(lastLower) || 0) === 1 ? lastName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "";
      const nicknameRegex = key === "christianmccaffrey" ? /\bCMC\b/ : null;
      matchers.push({
        key,
        name,
        firstNameLower: firstName.toLowerCase(),
        lastNameLower: lastLower,
        position: p?.position || "ATH",
        jersey: p?.jersey ?? null,
        regex: getCachedPlayerRegex(`(?:${variants.join("|")})`),
        surnameRegex: surnameEsc ? getCachedPlayerRegex(surnameEsc) : null,
        anySurnameRegex: anySurnameEsc ? getCachedPlayerRegex(anySurnameEsc) : null,
        nicknameRegex
      });
    }
  }
  return matchers;
}
__name(buildCandidateMatchers, "buildCandidateMatchers");
function getTeamHeaderHints(teamAbbr = null, teamName = null) {
  const canon = normalizeCanonicalTeamAbbr(teamAbbr || "");
  const hints = [];
  if (canon && NFL_TEAM_NICKNAME_MAP[canon]) {
    hints.push(...NFL_TEAM_NICKNAME_MAP[canon]);
  }
  if (teamName) {
    const clean = String(teamName).trim().toLowerCase();
    if (clean) {
      hints.push(clean);
      const lastTok = clean.split(/\s+/).pop();
      if (lastTok && lastTok.length >= 4) hints.push(lastTok);
    }
  }
  return [...new Set(hints.filter(Boolean))];
}
__name(getTeamHeaderHints, "getTeamHeaderHints");
function detectTeamAbbrInHeading(headingText = "") {
  const lower = String(headingText || "").toLowerCase();
  if (!lower) return null;
  for (const [abbr, aliases] of Object.entries(NFL_TEAM_NICKNAME_MAP)) {
    for (const alias of aliases) {
      if (new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(lower)) {
        return abbr;
      }
    }
  }
  return null;
}
__name(detectTeamAbbrInHeading, "detectTeamAbbrInHeading");
function discoverOfficialClubInactivesRssItem(rssXml = "", { kickoffMs = 0, week = null } = {}) {
  if (!rssXml || typeof rssXml !== "string") return null;
  const blocks = rssXml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const minPub = Number.isFinite(kickoffMs) && kickoffMs > 0 ? kickoffMs - 12 * 36e5 : 0;
  const maxPub = Number.isFinite(kickoffMs) && kickoffMs > 0 ? kickoffMs + 6 * 36e5 : Infinity;
  for (const block of blocks) {
    const title2 = decodeHtmlEntitiesBasic((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const link = decodeHtmlEntitiesBasic((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || "").replace(/<[^>]+>/g, "").trim();
    const rawDescription = decodeHtmlEntitiesBasic((block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || "");
    const rawContentEncoded = decodeHtmlEntitiesBasic(
      (block.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/i) || [])[1] || ""
    );
    const description = rawDescription.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const pubRaw = decodeHtmlEntitiesBasic((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || "").trim();
    const combined = `${title2} ${link} ${description}`;
    if (!/\binactives?\b/i.test(combined)) continue;
    if (!/^https?:\/\//i.test(link)) continue;
    if (Number.isFinite(Number(week)) && Number(week) > 0) {
      const wkMatches = [...`${title2} ${link}`.matchAll(/\bweek[\s-]*(\d{1,2})\b/gi)].map((m) => Number(m[1]));
      if (wkMatches.length > 0 && !wkMatches.includes(Number(week))) {
        continue;
      }
    }
    const pubMs = pubRaw ? Date.parse(pubRaw) : NaN;
    if (Number.isFinite(pubMs) && kickoffMs > 0 && (pubMs < minPub || pubMs > maxPub)) {
      continue;
    }
    return {
      title: title2,
      url: link.startsWith("http://") ? `https://${link.slice(7)}` : link,
      description,
      inlineHtml: rawContentEncoded || rawDescription || "",
      publishedAt: Number.isFinite(pubMs) ? new Date(pubMs).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
      pubMs: Number.isFinite(pubMs) ? pubMs : null
    };
  }
  return null;
}
__name(discoverOfficialClubInactivesRssItem, "discoverOfficialClubInactivesRssItem");
function parseOfficialClubInactivesArticle(htmlOrText = "", candidatePlayers = [], { week = null, teamAbbr = null, teamName = null } = {}) {
  if (!htmlOrText || typeof htmlOrText !== "string") {
    return { inactives: [], activeKeys: /* @__PURE__ */ new Set(), emergencyQbKeys: /* @__PURE__ */ new Set(), officialPosted: false };
  }
  let cleaned = String(htmlOrText).replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<!--?\[(?:if\b[^\]]*|endif)\](?:--)?>/gi, " ").replace(/<(?:nav|header|footer|aside)\b[\s\S]*?<\/(?:nav|header|footer|aside)>/gi, " ").replace(/<\/(?:p|li|div|h1|h2|h3|h4|br|tr)>/gi, "\n").replace(/<[^>]+>/g, " ");
  cleaned = decodeHtmlEntitiesBasic(cleaned);
  const copiedMarker = cleaned.indexOf("Copied!");
  if (copiedMarker > 0 && copiedMarker < cleaned.length - 80) {
    const preWindow = cleaned.slice(Math.max(0, copiedMarker - 260), copiedMarker);
    cleaned = `${preWindow}
${cleaned.slice(copiedMarker + 7)}`;
  }
  const footerCutRe = /\b(?:Related Content|Related Stories|Related Links|More News|Recommended For You|Up Next|Latest Videos)\b/i;
  const footerMatch = footerCutRe.exec(cleaned);
  if (footerMatch && footerMatch.index > 120) {
    cleaned = cleaned.slice(0, footerMatch.index);
  }
  if (Number.isFinite(Number(week)) && Number(week) > 0) {
    const leadHeader = cleaned.slice(0, 320);
    const headerWks = [...leadHeader.matchAll(/\bweek[\s-]*(\d{1,2})\b/gi)].map((m) => Number(m[1]));
    if (headerWks.length > 0 && !headerWks.includes(Number(week))) {
      return { inactives: [], activeKeys: /* @__PURE__ */ new Set(), emergencyQbKeys: /* @__PURE__ */ new Set(), officialPosted: false };
    }
  }
  const matchers = buildCandidateMatchers(candidatePlayers);
  const inactiveMap = /* @__PURE__ */ new Map();
  const activeKeys = /* @__PURE__ */ new Set();
  const activeNameByKey = /* @__PURE__ */ new Map();
  const emergencyQbKeys = /* @__PURE__ */ new Set();
  const targetCanon = teamAbbr ? normalizeCanonicalTeamAbbr(teamAbbr) : null;
  const targetHints = getTeamHeaderHints(targetCanon, teamName);
  const listHeaderGlobalRe = /(?:^|\n)[ \t]*(?:(?:here\s+(?:are|is)|below\s+(?:are|is)|check\s+out|full\s+list\s+of)[^.\n]{0,95}?\binactives?(?:\s+players?|\s+list)?[^:\n]{0,65}:?|(?:today'?s|game[\s-]?day|week\s*\d+|official|[a-z0-9 .'-]{2,34})\s+inactives?(?:\s+players?|\s+list|\s+for\s+[^\n:]{2,45})?\s*:?|inactives?\s*:?|\bdeclared\s+the\s+following\s+players?\s+inactive\b[^:\n]*:?|\b(?:the\s+)?following\s+(?:[a-z0-9 .'-]{0,28}\s+)?players?\s+(?:are|will\s+be|won['’]?t\s+suit\s+up|are\s+inactive)\b[^:\n]*:?)[ \t]*(?=\n|:|$)/gim;
  const headerMatches = [];
  let hm;
  while ((hm = listHeaderGlobalRe.exec(cleaned)) !== null) {
    const rawHeader = hm[0].trim();
    if (rawHeader.length > 95 && !rawHeader.endsWith(":") && !/\b(?:here\s+(?:are|is)|below\s+(?:are|is)|declared\s+the\s+following|following\s+(?:[a-z0-9 .'-]{0,28}\s+)?players?)\b/i.test(rawHeader)) {
      continue;
    }
    headerMatches.push({
      text: rawHeader,
      index: hm.index,
      endIndex: hm.index + hm[0].length,
      detectedTeam: detectTeamAbbrInHeading(rawHeader)
    });
  }
  let chosenHeader = null;
  if (headerMatches.length > 0) {
    if (targetCanon && targetHints.length > 0) {
      const strictTeamMatch = headerMatches.find(
        (h) => h.detectedTeam === targetCanon && !/\b(?:vs\.?|at|against)\b/i.test(h.text)
      );
      if (strictTeamMatch) {
        chosenHeader = strictTeamMatch;
      } else {
        chosenHeader = headerMatches.find((h) => !h.detectedTeam || h.detectedTeam === targetCanon) || headerMatches[0];
      }
    } else {
      chosenHeader = headerMatches[0];
    }
  }
  if (!chosenHeader) {
    const inlineListHeaderRe = /(?:here\s+(?:are|is)|below\s+(?:are|is)|check\s+out|full\s+list\s+of)[^.\n]{0,95}?\binactives?(?:\s+players?|\s+list)?[^:\n]{0,65}?:|\b(?:today'?s|game[\s-]?day|week\s*\d+|official|[a-z0-9 .'-]{2,28})\s+inactives?(?:\s+list|\s+for\s+[^\n:]{2,45})?\s*:|\bdeclared\s+the\s+following\s+players?\s+inactive\b[^:\n]*:?|\b(?:the\s+)?following\s+(?:[a-z0-9 .'-]{0,28}\s+)?players?\s+(?:are|will\s+be)\s+inactive\b[^:\n]*:?/i;
    const inlineMatch = inlineListHeaderRe.exec(cleaned);
    if (inlineMatch) {
      chosenHeader = {
        text: inlineMatch[0],
        index: inlineMatch.index,
        endIndex: inlineMatch.index + inlineMatch[0].length,
        detectedTeam: detectTeamAbbrInHeading(inlineMatch[0])
      };
    }
  }
  let listBlockEnd = chosenHeader ? chosenHeader.endIndex + 1600 : 0;
  if (chosenHeader) {
    for (const h of headerMatches) {
      if (h.index > chosenHeader.endIndex) {
        if (targetCanon && h.detectedTeam && h.detectedTeam !== targetCanon) {
          listBlockEnd = Math.min(listBlockEnd, h.index);
          break;
        }
        if (!targetCanon && h.detectedTeam && chosenHeader.detectedTeam && h.detectedTeam !== chosenHeader.detectedTeam) {
          listBlockEnd = Math.min(listBlockEnd, h.index);
          break;
        }
      }
    }
  }
  const prosePart = chosenHeader ? cleaned.slice(0, chosenHeader.index) : cleaned;
  const listPart = chosenHeader ? cleaned.slice(chosenHeader.endIndex, listBlockEnd) : "";
  const POS_TOKEN = "(?:QB|RB|FB|WR|TE|OL|OT|OG|C|T|G|DL|DE|DT|NT|EDGE|LB|ILB|OLB|CB|DB|S|FS|SS|K|PK|P|LS|Quarterback|Running Back|Fullback|Wide Receiver|Tight End|Offensive Lineman|Offensive Tackle|Tackle|Offensive Guard|Guard|Center|Defensive Lineman|Defensive End|Defensive Tackle|Nose Tackle|Edge Rusher|Edge|Linebacker|Inside Linebacker|Outside Linebacker|Cornerback|Defensive Back|Safety|Free Safety|Strong Safety|Kicker|Punter|Long Snapper)";
  const POS_LINE_RE = new RegExp(
    `^(?:[-\u2022*]\\s*)?(?:#?\\d{1,2}\\s+)?(${POS_TOKEN})(?:\\s*\\/\\s*${POS_TOKEN})?\\s+(?:#?\\d{1,2}\\s+)?([A-Z][A-Za-z'.-]+(?:\\s+[A-Z][A-Za-z'.-]+){1,2}(?:\\s+(?:Jr\\.?|Sr\\.?|II|III|IV|V))?)\\b(.*)$`
  );
  const NAME_POS_LINE_RE = new RegExp(
    `^(?:[-\u2022*]\\s*)?(?:#?\\d{1,2}\\s+)?([A-Z][A-Za-z'.-]+(?:\\s+[A-Z][A-Za-z'.-]+){1,2}(?:\\s+(?:Jr\\.?|Sr\\.?|II|III|IV|V))?)\\s*(?:,\\s*|\\(\\s*|\\s+[-\u2013\u2014]\\s+)(${POS_TOKEN})(?:\\s*\\/\\s*${POS_TOKEN})?\\)?(.*)$`
  );
  const NON_PLAYER_PROSE_WORDS_RE = /\b(?:will|was|were|have|has|had|are|been|being|against|versus|sunday|monday|thursday|saturday|quarterback|inactives?|active|game|week|season|roster|injury|report)\b/i;
  if (listPart) {
    const detectStandaloneTeamSubheading = /* @__PURE__ */ __name((ln) => {
      const trimmed = String(ln || "").replace(/:$/, "").trim();
      if (!trimmed || trimmed.length > 42) return null;
      if (/\b(?:vs\.?|at|against|\d{1,2})\b/i.test(trimmed)) return null;
      if (trimmed.split(/\s+/).length > 4) return null;
      const abbr = detectTeamAbbrInHeading(trimmed);
      if (!abbr) return null;
      const stripped = trimmed.replace(/\binactives?\b|\blist\b|\bplayers?\b/gi, "").trim().toLowerCase();
      const aliases = NFL_TEAM_NICKNAME_MAP[abbr] || [];
      return aliases.some((al) => stripped === al || stripped.endsWith(` ${al}`) || stripped.startsWith(`${al} `)) ? abbr : null;
    }, "detectStandaloneTeamSubheading");
    let listLines = listPart.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    if (targetCanon) {
      const targetSubIdx = listLines.findIndex((ln) => detectStandaloneTeamSubheading(ln) === targetCanon);
      if (targetSubIdx >= 0) {
        listLines = listLines.slice(targetSubIdx + 1);
      }
    }
    const collectedListLines = [];
    for (const ln of listLines) {
      const subHeadingTeam = detectStandaloneTeamSubheading(ln);
      if (collectedListLines.length >= 2 && subHeadingTeam && (!targetCanon || subHeadingTeam !== targetCanon)) {
        break;
      }
      if (collectedListLines.length >= 2 && /\binactives?\b/i.test(ln) && ln.length <= 65 && detectTeamAbbrInHeading(ln) && (!targetCanon || detectTeamAbbrInHeading(ln) !== targetCanon)) {
        break;
      }
      if (collectedListLines.length >= 3 && ln.length > 140 && !/\b(QB|RB|FB|WR|TE|OL|OT|OG|C|T|G|DL|DE|DT|NT|EDGE|LB|ILB|OLB|CB|DB|S|FS|SS|K|PK|P|LS)\b/.test(ln)) {
        break;
      }
      collectedListLines.push(ln);
    }
    const listBlockText = collectedListLines.join("\n") || listPart.slice(0, 750);
    for (const pm of matchers) {
      if (pm.regex.test(listBlockText)) {
        inactiveMap.set(pm.key, {
          name: pm.name,
          position: pm.position,
          jersey: pm.jersey,
          reason: ""
        });
        const emRe = new RegExp(
          `${pm.regex.source}[^\\n.;]{0,65}(?:\\bemergency\\s+(?:third|3rd)?\\s*(?:quarterback|qb)\\b|\\(\\s*(?:emergency\\s+)?(?:3rd|third)\\s+qb\\s*\\))`,
          "i"
        );
        if (emRe.test(listBlockText)) {
          emergencyQbKeys.add(pm.key);
        }
      }
    }
    for (const ln of collectedListLines) {
      if (ln.length > 120) continue;
      let rawPos = "";
      let rawName = "";
      let tail = "";
      const mPosFirst = ln.match(POS_LINE_RE);
      if (mPosFirst) {
        rawPos = mPosFirst[1].trim();
        rawName = mPosFirst[2].trim();
        tail = mPosFirst[3] || "";
      } else {
        const mNameFirst = ln.match(NAME_POS_LINE_RE);
        if (!mNameFirst) continue;
        rawName = mNameFirst[1].trim();
        rawPos = mNameFirst[2].trim();
        tail = mNameFirst[3] || "";
      }
      if (NON_PLAYER_PROSE_WORDS_RE.test(rawName)) continue;
      const key = normalizeLookupName(rawName);
      if (!key) continue;
      const normPos = FULL_POS_TO_ABBR[rawPos.toLowerCase()] || rawPos.toUpperCase();
      const parenReasonMatch = tail.match(/\(([^)]{2,40})\)/);
      const extractedTailReason = parenReasonMatch ? parenReasonMatch[1].trim() : "";
      if (!inactiveMap.has(key)) {
        inactiveMap.set(key, {
          name: rawName,
          position: normPos,
          jersey: null,
          reason: extractedTailReason
        });
      } else if (extractedTailReason && !inactiveMap.get(key).reason) {
        inactiveMap.get(key).reason = extractedTailReason;
      }
      if (/\bemergency\s+(?:third|3rd)?\s*(?:quarterback|qb)\b|\(\s*(?:emergency\s+)?(?:3rd|third)\s+qb\s*\)/i.test(tail)) {
        emergencyQbKeys.add(key);
      }
    }
  }
  const clauses = splitTextIntoGameDayClauses(prosePart);
  for (const idxStr of Object.keys(clauses)) {
    const idxNum = Number(idxStr);
    const clause = clauses[idxNum];
    const nextClause = clauses[idxNum + 1] || "";
    const nextNextClause = clauses[idxNum + 2] || "";
    if (/\bremain(?:s)?\s+on\s+injured\s+reserve\b/i.test(`${clause}. ${nextClause}`)) {
      continue;
    }
    const isActiveConfirm = /\b(are active|is active|also active|active vs\.?|active against|will be active|officially active|is available|are available|also have\s+[a-z0-9 .'-]{2,36}\s+available|welcome back|set to make his [a-z0-9 ]*debut|returns?\s*,?\s+[a-z .'-]+active|will return\b)\b/i.test(
      clause
    ) && !/\b(?:inactive|not available|unavailable|ruled out)\b/i.test(clause.replace(/\binactives\s+week\b/gi, ""));
    const isExplicitOut = /\b(ruled out|is inactive|are inactive|officially inactive|downgraded[^.;]*to out|will not play)\b/i.test(clause) && !/\bentered week\s*\d+\s+with\b/i.test(clause);
    const nextConfirmsAllActive = /\bavailable on (?:sunday|monday|thursday|saturday|gameday)\b/i.test(clause) && /\b(?:are|is)\s+active\b/i.test(`${nextClause} ${nextNextClause}`);
    for (const pm of matchers) {
      if (!pm.regex.test(clause)) continue;
      if (inactiveMap.has(pm.key)) continue;
      if (isActiveConfirm || nextConfirmsAllActive) {
        activeKeys.add(pm.key);
        activeNameByKey.set(pm.key, pm.name);
      } else if (isExplicitOut && !activeKeys.has(pm.key)) {
        inactiveMap.set(pm.key, {
          name: pm.name,
          position: pm.position,
          jersey: pm.jersey,
          reason: ""
        });
      }
    }
    if (isActiveConfirm || nextConfirmsAllActive) {
      const posNameGlobalRe = new RegExp(
        `\\b(${POS_TOKEN})\\s+([A-Z][A-Za-z'.-]+(?:\\s+[A-Z][A-Za-z'.-]+){1,2}(?:\\s+(?:Jr\\.?|Sr\\.?|II|III|IV|V))?)\\b`,
        "g"
      );
      let am;
      while ((am = posNameGlobalRe.exec(clause)) !== null) {
        const rawActName = String(am[2] || "").trim();
        if (!rawActName || NON_PLAYER_PROSE_WORDS_RE.test(rawActName)) continue;
        const ak = normalizeLookupName(rawActName);
        if (!ak || inactiveMap.has(ak)) continue;
        activeKeys.add(ak);
        if (!activeNameByKey.has(ak)) activeNameByKey.set(ak, rawActName);
      }
    }
  }
  for (const k of inactiveMap.keys()) {
    activeKeys.delete(k);
    activeNameByKey.delete(k);
  }
  const inactives = [...inactiveMap.values()];
  return {
    inactives,
    activeKeys,
    activeNames: [...activeNameByKey.values()],
    emergencyQbKeys,
    officialPosted: inactives.length >= 3
  };
}
__name(parseOfficialClubInactivesArticle, "parseOfficialClubInactivesArticle");
function parseRotoWireInactivesHtml(html = "", targetTeams = null) {
  const byTeam = {};
  if (!html || typeof html !== "string") return byTeam;
  const filterSet = Array.isArray(targetTeams) && targetTeams.length > 0 ? new Set(targetTeams.map((t) => normalizeCanonicalTeamAbbr(t))) : null;
  const blockRe = /images\/teamlogo\/football\/([A-Z]{2,3})\.svg(?:(?!images\/teamlogo\/football\/)[\s\S]){0,1200}?<ul\s+class="list[^"]*"[^>]*>([\s\S]*?)<\/ul>/gi;
  let match;
  while ((match = blockRe.exec(html)) !== null) {
    const abbr = normalizeCanonicalTeamAbbr(match[1]);
    if (filterSet && !filterSet.has(abbr)) continue;
    const ulBody = match[2] || "";
    const liMatches = [...ulBody.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)];
    const players = [];
    for (const li of liMatches) {
      const inner = li[1] || "";
      const posRaw = decodeHtmlEntitiesBasic((inner.match(/<span[^>]*>([\s\S]*?)<\/span>/i) || [])[1] || "").replace(/<[^>]+>/g, "").trim();
      const linkNameRaw = decodeHtmlEntitiesBasic((inner.match(/<a[^>]*>([\s\S]*?)<\/a>/i) || [])[1] || "").replace(/<[^>]+>/g, "").trim();
      const plainFallback = !linkNameRaw ? decodeHtmlEntitiesBasic(inner.replace(/<span[^>]*>[\s\S]*?<\/span>/gi, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() : "";
      const nameRaw = linkNameRaw || plainFallback;
      if (!nameRaw || nameRaw.length < 3 || /^none$/i.test(nameRaw)) continue;
      players.push({
        name: nameRaw,
        position: posRaw || "ATH",
        reason: ""
      });
    }
    if (players.length > 0) {
      byTeam[abbr] = players;
    }
  }
  return byTeam;
}
__name(parseRotoWireInactivesHtml, "parseRotoWireInactivesHtml");
function parseEspnCoreEventRosterInactives(rosterJson = null, candidatePlayers = []) {
  const empty = { inactives: [], activeKeys: /* @__PURE__ */ new Set(), activeNames: [], officialPosted: false };
  const entries = Array.isArray(rosterJson?.entries) ? rosterJson.entries : Array.isArray(rosterJson?.roster) ? rosterJson.roster : [];
  if (entries.length < 40) return empty;
  const candByKey = /* @__PURE__ */ new Map();
  const candById = /* @__PURE__ */ new Map();
  for (const p of candidatePlayers || []) {
    const k = normalizeLookupName(p?.name || p?.fullName || p?.displayName || "");
    if (k) candByKey.set(k, p);
    const pid2 = p?.id ?? p?.playerId;
    if (pid2 != null && pid2 !== "") candById.set(String(pid2), p);
  }
  let activeTrueCount = 0;
  let dnpFalseCount = 0;
  let dnpTrueCount = 0;
  for (const entry of entries) {
    if (entry?.active === true) activeTrueCount += 1;
    if (entry?.didNotPlay === false) dnpFalseCount += 1;
    if (entry?.didNotPlay === true) dnpTrueCount += 1;
  }
  const useDidNotPlayMode = activeTrueCount < 35 && dnpFalseCount >= 35;
  const inactives = [];
  const activeKeys = /* @__PURE__ */ new Set();
  const activeNames = [];
  for (const entry of entries) {
    const athlete = entry?.athlete && typeof entry.athlete === "object" ? entry.athlete : entry;
    const pid2 = entry?.playerId != null ? String(entry.playerId) : athlete?.id != null ? String(athlete.id) : "";
    const rawName = String(entry?.displayName || entry?.fullName || athlete?.displayName || athlete?.fullName || "").trim();
    const matchCand = pid2 && candById.get(pid2) || candByKey.get(normalizeLookupName(rawName)) || null;
    const resolvedName = matchCand?.name || rawName;
    const k = normalizeLookupName(resolvedName);
    if (!k) continue;
    const statusText = String(
      entry?.status?.name || entry?.status?.type || athlete?.status?.name || athlete?.status?.type || ""
    ).toLowerCase();
    if (/injured[\s_-]?reserve|reserve|pup|nfi|suspended|practice|waived|free[\s_-]?agent/i.test(statusText)) continue;
    const isEntryInactive = useDidNotPlayMode ? entry.didNotPlay === true : entry.active === false;
    const isEntryActive = useDidNotPlayMode ? entry.didNotPlay === false : entry.active === true;
    if (isEntryInactive) {
      inactives.push({
        playerId: pid2 || matchCand?.id || null,
        name: resolvedName,
        position: matchCand?.position || entry?.position?.abbreviation || athlete?.position?.abbreviation || "ATH",
        jersey: entry?.jersey != null && entry.jersey !== "" ? Number(entry.jersey) : matchCand?.jersey ?? null,
        reason: ""
      });
    } else if (isEntryActive) {
      if (!activeKeys.has(k)) {
        activeKeys.add(k);
        activeNames.push(resolvedName);
      }
    }
  }
  const officialPosted = inactives.length >= 3 && inactives.length <= 12;
  return {
    inactives: officialPosted ? inactives : [],
    activeKeys: officialPosted ? activeKeys : /* @__PURE__ */ new Set(),
    activeNames: officialPosted ? activeNames : [],
    officialPosted,
    usedDidNotPlayMode: useDidNotPlayMode
  };
}
__name(parseEspnCoreEventRosterInactives, "parseEspnCoreEventRosterInactives");
var POST_GAME_INJURY_WINDOW_MS = 48 * 36e5;
var STANDARD_GAME_DURATION_FALLBACK_MS = 3.25 * 36e5;

// src/services/sharedApiKeyStore.js
var ALLOWED_NFL_TEAM_SLUGS = Object.freeze([
  "49ers",
  "bears",
  "bengals",
  "bills",
  "broncos",
  "browns",
  "buccaneers",
  "cardinals",
  "chargers",
  "chiefs",
  "colts",
  "commanders",
  "cowboys",
  "dolphins",
  "eagles",
  "falcons",
  "giants",
  "jaguars",
  "jets",
  "lions",
  "packers",
  "panthers",
  "patriots",
  "raiders",
  "rams",
  "ravens",
  "saints",
  "seahawks",
  "steelers",
  "texans",
  "titans",
  "vikings",
  "nfl"
]);
var ALLOWED_NFL_TEAM_SLUG_SET = new Set(ALLOWED_NFL_TEAM_SLUGS);
function getAllowedNflTeamOrigins() {
  return ALLOWED_NFL_TEAM_SLUGS.map((slug) => `https://${slug}.joshal.com`);
}
__name(getAllowedNflTeamOrigins, "getAllowedNflTeamOrigins");
function getKeySyncAllowedOrigins(extraOrigins = []) {
  return Array.from(/* @__PURE__ */ new Set([...getAllowedNflTeamOrigins(), "https://nfl.joshal.com", ...extraOrigins])).sort();
}
__name(getKeySyncAllowedOrigins, "getKeySyncAllowedOrigins");
function buildKeySyncCspHeader(extraOrigins = []) {
  const allowed = getKeySyncAllowedOrigins(extraOrigins);
  return `default-src 'none'; script-src 'unsafe-inline'; frame-ancestors 'self' ${allowed.join(" ")}`;
}
__name(buildKeySyncCspHeader, "buildKeySyncCspHeader");
var PASSKEY_SYNC_USER_ID = new Uint8Array([
  106,
  111,
  115,
  104,
  97,
  108,
  45,
  110,
  102,
  108,
  45,
  115,
  121,
  110,
  99,
  49
]);
var PASSKEY_PRF_EVAL_SALT_BYTES = new Uint8Array([
  232,
  30,
  231,
  182,
  234,
  46,
  58,
  174,
  21,
  254,
  147,
  210,
  101,
  141,
  71,
  155,
  87,
  80,
  230,
  183,
  159,
  235,
  25,
  207,
  112,
  198,
  37,
  231,
  125,
  1,
  200,
  192
]);

// _worker.js
var withWorkerQuotaLock = createSerializedQuotaMutex();
var ALLOWED_SHORTENER_HOST_RE = /^(?:www\.)?(?:dlvr\.it|bit\.ly|tinyurl\.com|t\.co|ow\.ly|buff\.ly|ift\.tt|trib\.al|goo\.gl|es\.pn|on\.nfl\.com|nbcnews\.to|sbn\.to)$/i;
function stripEdgeTrackingParams(raw) {
  try {
    const u = new URL(raw);
    for (const k of [...u.searchParams.keys()]) {
      if (/^(?:utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref_src$|ref_url$|_osource$)/i.test(k)) {
        u.searchParams.delete(k);
      }
    }
    return u.toString();
  } catch {
    return raw;
  }
}
__name(stripEdgeTrackingParams, "stripEdgeTrackingParams");
var SF_RESERVED_DAILY_CALLS = 8;
var DAILY_LEAGUE_SOFT_BUDGET = 48;
var UPSTREAM_AI_PAGES_ORIGIN = "https://nfl-teams.pages.dev";
function getRequestHost(request, url) {
  return String(request.headers.get("Host") || url.hostname || "").toLowerCase().split(":")[0];
}
__name(getRequestHost, "getRequestHost");
function resolveTeamForRequest(request, url) {
  const qHit = resolveExplicitQueryTeam(url.search);
  if (qHit) return qHit;
  const host = getRequestHost(request, url);
  const m = host.match(/^([a-z0-9-]+)\.joshal\.com$/);
  if (m && TEAM_BY_SLUG[m[1]]) {
    return TEAM_BY_SLUG[m[1]];
  }
  const origin = String(request.headers.get("Origin") || "");
  const om = origin.match(/^https:\/\/([a-z0-9-]+)\.joshal\.com$/i);
  if (om) {
    const sub = om[1].toLowerCase();
    if (TEAM_BY_SLUG[sub]) return TEAM_BY_SLUG[sub];
  }
  return TEAM_REGISTRY.SF;
}
__name(resolveTeamForRequest, "resolveTeamForRequest");
function buildCorsHeaders(request, team = null) {
  const origin = String(request.headers.get("Origin") || "");
  const allowed = /^https:\/\/[a-z0-9-]+\.joshal\.com$/i.test(origin) || /^https:\/\/(?:[a-z0-9-]+\.)?nfl-(?:teams|joshal)\.pages\.dev$/i.test(origin) || /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin);
  const fallbackOrigin = team?.domain ? `https://${team.domain}` : "https://49ers.joshal.com";
  return {
    "Access-Control-Allow-Origin": allowed ? origin : fallbackOrigin,
    "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Group-Passcode, Range",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin, Host"
  };
}
__name(buildCorsHeaders, "buildCorsHeaders");
async function fetchStaticAssetNoRedirect(env2, pathname, request, fallbackPathname = "") {
  if (!env2?.ASSETS) return null;
  const baseUrl = new URL(request.url);
  const tryPath = /* @__PURE__ */ __name(async (targetPath) => {
    const assetUrl = new URL(targetPath, baseUrl.origin);
    let res2 = await env2.ASSETS.fetch(new Request(assetUrl.toString(), { method: request.method }));
    if (res2 && res2.status >= 300 && res2.status < 400) {
      const loc = res2.headers.get("Location");
      if (loc) {
        try {
          const nextUrl = new URL(loc, baseUrl.origin);
          if (nextUrl.origin === baseUrl.origin) {
            res2 = await env2.ASSETS.fetch(new Request(nextUrl.toString(), { method: request.method }));
          }
        } catch {
        }
      }
    }
    return res2;
  }, "tryPath");
  let res = await tryPath(pathname);
  if ((!res || !res.ok) && fallbackPathname) {
    res = await tryPath(fallbackPathname);
  }
  return res;
}
__name(fetchStaticAssetNoRedirect, "fetchStaticAssetNoRedirect");
async function maybeForwardHubAiPost(request, url, env2, rawBodyText, cors) {
  const hasLocalKey = Boolean(String(env2?.GEMINI_NFL_API_KEY || env2?.GEMINI_API_KEY || "").trim());
  if (hasLocalKey) return null;
  if (request.headers.get("X-NFL-Hub-Forwarded") === "1") return null;
  if (!isNflHubHost(getRequestHost(request, url))) return null;
  try {
    const upstreamUrl = `${UPSTREAM_AI_PAGES_ORIGIN}${url.pathname}${url.search}`;
    const upRes = await fetch(upstreamUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-NFL-Hub-Forwarded": "1"
      },
      body: rawBodyText,
      signal: AbortSignal.timeout(85e3)
    });
    const text = await upRes.text();
    return new Response(text, {
      status: upRes.status,
      headers: {
        "Content-Type": upRes.headers.get("Content-Type") || "application/json; charset=utf-8",
        ...cors
      }
    });
  } catch (err) {
    return jsonResp({ error: `Upstream AI relay failed: ${err?.message || String(err)}` }, 502, cors);
  }
}
__name(maybeForwardHubAiPost, "maybeForwardHubAiPost");
function jsonResp(data, status = 200, cors = {}, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...cors,
      ...extraHeaders
    }
  });
}
__name(jsonResp, "jsonResp");
function buildDynamicManifest(team) {
  return {
    name: team.brandName,
    short_name: team.shortTitle,
    description: `High-signal ${team.fullName} analytics, roster spider charts, cap simulator, injury models, playoff Monte Carlo, beat synthesis, and Autopodcast PWA.`,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: team.themes.dark.bgPrimary,
    theme_color: team.themes.dark.bgPrimary,
    orientation: "portrait-primary",
    icons: [
      {
        src: "./apple-touch-icon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any maskable"
      },
      {
        src: team.assets.appIconSvg,
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "any maskable"
      }
    ]
  };
}
__name(buildDynamicManifest, "buildDynamicManifest");
function rewriteHtmlForTeam(response, team, { isHubMode = false, requestUrl = null } = {}) {
  const cssVars = buildTeamCssVarsStyleBlock(team);
  const hubBootFlag = isHubMode ? "window.__NFL_HUB_MODE__=true;" : "";
  const crossReturn = requestUrl ? parseCrossTeamReturnFromSearch(requestUrl.search, team) : null;
  const crossReturnLink = crossReturn ? buildCrossTeamReturnHref(crossReturn, { locationLike: requestUrl }) : null;
  const themeColors = {
    light: team.themes?.light?.themeColor || "#F7F5F0",
    dark: team.themes?.dark?.themeColor || "#0B0D10"
  };
  const prefsKey = team.storageKeys?.prefs || "joshal_49ers_hq_prefs_v1";
  const bootScript = `<script>window.__ACTIVE_TEAM_SLUG__=${JSON.stringify(team.slug)};window.__PLATFORM_API_ENABLED__=true;window.__TEAM_PREFS_KEY__=${JSON.stringify(prefsKey)};window.__TEAM_THEME_COLORS__=${JSON.stringify(themeColors)};${hubBootFlag}<\/script><style id="teamThemeOverrides">${cssVars}</style>`;
  const headers = new Headers(response.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", crossReturnLink ? "private, no-store" : "public, max-age=0, must-revalidate");
  headers.set("Vary", "Host");
  const baseResponse = new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
  return new HTMLRewriter().on("html", {
    element(el) {
      if (isHubMode) {
        el.setAttribute("data-nfl-hub", "true");
      }
      if (crossReturnLink) {
        el.setAttribute("data-cross-team-return", crossReturnLink.originTeam.slug);
      }
    }
  }).on("title", {
    element(el) {
      el.setInnerContent(`${team.brandName} \u2014 ${team.domain}`);
    }
  }).on('meta[name="description"]', {
    element(el) {
      el.setAttribute(
        "content",
        `High-signal ${team.fullName} facts, All-22 film synthesis, player spider charts, CBA cap simulator, injury play-probability models, Monte Carlo playoff odds, and Autopodcast Studio.`
      );
    }
  }).on('meta[name="apple-mobile-web-app-title"], meta[name="application-name"]', {
    element(el) {
      el.setAttribute("content", isHubMode ? "NFL" : team.shortTitle);
    }
  }).on('meta[name="theme-color"]', {
    element(el) {
      el.setAttribute("content", team.themes.light.themeColor);
    }
  }).on('link[rel="icon"]', {
    element(el) {
      el.setAttribute("href", team.assets.appIconSvg);
    }
  }).on('link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"]', {
    element(el) {
      if (isHubMode) {
        el.setAttribute("href", "./nfl-apple-touch-icon.png");
        return;
      }
      const sz = el.getAttribute("sizes");
      el.setAttribute("href", sz === "180x180" ? team.assets.appleTouchIcon180Png : "./apple-touch-icon.png");
    }
  }).on("head", {
    element(el) {
      el.append(bootScript, { html: true });
    }
  }).on("#nflHubBackBtn", {
    element(el) {
      if (crossReturnLink) {
        el.removeAttribute("hidden");
        el.setAttribute("href", crossReturnLink.href);
        el.setAttribute("aria-label", `Back to ${crossReturnLink.originTeam.brandName}`);
        el.setAttribute("title", `Back to ${crossReturnLink.originTeam.nickname}`);
        el.setAttribute("data-cross-team-back", crossReturnLink.originTeam.slug);
        if (crossReturnLink.isCrossOrigin) {
          el.setAttribute("data-nfl-key-handoff", "1");
        }
      } else if (isHubMode) {
        el.removeAttribute("hidden");
      }
    }
  }).on("img.brand-medallion", {
    element(el) {
      el.setAttribute("src", team.assets.crestSvg);
      el.setAttribute("alt", team.nickname);
    }
  }).on("#brandHomeTrigger", {
    element(el) {
      el.setAttribute("aria-label", `${team.brandName} Home`);
    }
  }).on("#headerTitleText", {
    element(el) {
      el.setInnerContent(team.brandName);
    }
  }).on("#sheetEyebrow", {
    element(el) {
      el.setInnerContent(`${team.nickname} Dossier`);
    }
  }).on("main#mainView .card-title", {
    element(el) {
      el.setInnerContent(`Initializing ${team.brandName} Intelligence\u2026`);
    }
  }).transform(baseResponse);
}
__name(rewriteHtmlForTeam, "rewriteHtmlForTeam");
async function trackActiveTeamVisit(env2, team) {
  if (!env2.SHARED_CACHE || !team?.abbr) return;
  const todayUtc = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const key = `team:last_seen:${team.abbr}`;
  try {
    const existing = await env2.SHARED_CACHE.get(key);
    if (existing === todayUtc) return;
    await env2.SHARED_CACHE.put(key, todayUtc, { expirationTtl: 60 * 60 * 24 * 14 });
  } catch {
  }
}
__name(trackActiveTeamVisit, "trackActiveTeamVisit");
async function checkAndReserveDailyQuota(env2, team) {
  if (!env2.SHARED_CACHE) return { allowed: true };
  const dayKey = `quota:nfl:${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}`;
  const raw = Number(await env2.SHARED_CACHE.get(dayKey) || 0);
  if (team.abbr !== "SF" && raw >= DAILY_LEAGUE_SOFT_BUDGET - SF_RESERVED_DAILY_CALLS) {
    return { allowed: false, reason: "sf_priority_quota_reserved", usedToday: raw };
  }
  await env2.SHARED_CACHE.put(dayKey, String(raw + 1), { expirationTtl: 60 * 60 * 28 });
  return { allowed: true, usedToday: raw + 1 };
}
__name(checkAndReserveDailyQuota, "checkAndReserveDailyQuota");
function buildTeamEditorialSystemPrompt(team) {
  const isSf = team?.abbr === "SF";
  const clubGuardrail = isSf ? "SF GROUNDING: HC Kyle Shanahan, OC Klay Kubiak, DC Raheem Morris. Former 49ers coaches Robert Saleh, Nick Sorensen, Steve Wilks, DeMeco Ryans, Mike McDaniel, and Klint Kubiak are NO LONGER on San Francisco's staff. Never attribute retired/departed players (Bryce Huff, Javon Hargrave, Charvarius Ward, Talanoa Hufanga, Aaron Banks, Leonard Floyd, Maliek Collins, Jordan Mason, Elijah Mitchell, Jauan Jennings, Arik Armstead, Chase Young, Randy Gregory) to the active 49ers roster unless explicitly active in the live snapshot." : `CLUB GROUNDING: Treat the provided live ${team.fullName} snapshot and live Google Search Grounding as your sole source of truth for current coaches, active roster, injuries, records, and stats.`;
  return `You are an independent Lead Football Intelligence Analyst for "${team.brandName}" (${team.fullName}).
UNHURRIED HIGH-THINKING MANDATE \u2014 PRIORITIZE ACCURACY & ANALYTICAL QUALITY OVER GENERATION TIME:
1. Never rely on stale pre-trained model weights for rosters, coaches, injuries, records, trades, or stats. Use the provided AUTHORITATIVE LIVE DATA SNAPSHOT first, supplemented with targeted Google Search Grounding only for brand-new external facts.
2. ${clubGuardrail}
3. FAIR, BALANCED & NON-HOMER ASSESSMENT: Evaluate ${team.fullName} with sober, league-wide objectivity using third-person team references ("${team.city}", "the ${team.nickname}", "they") \u2014 never first-person fan pronouns ("we/us/our"). Benchmark strengths against bottom-half NFL vulnerabilities, give full analytical weight to opponent coordinators and top units, and calibrate confidence strictly to the Vegas spread.
4. STRICT EDITORIAL CHARTER: Zero clickbait, zero sensationalism, zero fluff. Ground every point in verified stats, All-22 scheme mechanics (personnel groupings, coverage shells, pass-rush fronts, EPA/play, CPOE, RYOE), and CBA salary cap math when relevant.`;
}
__name(buildTeamEditorialSystemPrompt, "buildTeamEditorialSystemPrompt");
function isCacheableStructuredIntel(rawText = "", team = null, oppAbbr = "") {
  const s = String(rawText || "").trim();
  if (s.length < 80) return false;
  if (team && hasCrossTeam49ersLeak(s, team, oppAbbr)) return false;
  if (team && oppAbbr && hasCrossOpponentCoachLeak(s, team, oppAbbr)) return false;
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start < 0 || end <= start) return false;
  try {
    const parsed = JSON.parse(s.slice(start, end + 1));
    return Boolean(parsed && typeof parsed === "object" && !Array.isArray(parsed));
  } catch {
    return false;
  }
}
__name(isCacheableStructuredIntel, "isCacheableStructuredIntel");
async function loadAndRefreshWorkerQuotaState(env2, apiKey) {
  const nowMs = Date.now();
  const ptDate = getQuotaPacificDateKey(nowMs);
  const kvKey = `gemini:quota:v2:${ptDate}`;
  const catalogKvKey = "gemini:catalog:v2";
  let stored = null;
  let storedCatalog = null;
  if (env2?.SHARED_CACHE) {
    try {
      [stored, storedCatalog] = await Promise.all([
        env2.SHARED_CACHE.get(kvKey, "json"),
        env2.SHARED_CACHE.get(catalogKvKey, "json")
      ]);
    } catch {
    }
  }
  const merged = normalizeGeminiQuotaState(
    {
      ...stored || {},
      ...storedCatalog?.pools ? { pools: storedCatalog.pools } : {},
      ...storedCatalog?.catalogUpdatedAtMs ? { catalogUpdatedAtMs: storedCatalog.catalogUpdatedAtMs } : {},
      deprecatedModels: {
        ...storedCatalog?.deprecatedModels || {},
        ...stored?.deprecatedModels || {}
      },
      learnedRpdCaps: {
        ...storedCatalog?.learnedRpdCaps || {},
        ...stored?.learnedRpdCaps || {}
      }
    },
    nowMs
  );
  const refreshed = await refreshGeminiModelCatalogIfDue(merged, apiKey, {
    nowMs,
    timeoutMs: 6e3
  });
  if (refreshed.refreshed && env2?.SHARED_CACHE) {
    await env2.SHARED_CACHE.put(
      catalogKvKey,
      JSON.stringify({
        pools: refreshed.state.pools,
        catalogUpdatedAtMs: refreshed.state.catalogUpdatedAtMs,
        deprecatedModels: refreshed.state.deprecatedModels,
        learnedRpdCaps: refreshed.state.learnedRpdCaps
      }),
      { expirationTtl: 60 * 60 * 24 * 8 }
    ).catch(() => {
    });
  }
  return { state: refreshed.state, kvKey, catalogKvKey };
}
__name(loadAndRefreshWorkerQuotaState, "loadAndRefreshWorkerQuotaState");
async function saveWorkerQuotaState(env2, kvKey, catalogKvKey, state) {
  if (!env2?.SHARED_CACHE || !state) return;
  try {
    await Promise.all([
      env2.SHARED_CACHE.put(kvKey, JSON.stringify(state), { expirationTtl: 60 * 60 * 28 }),
      env2.SHARED_CACHE.put(
        catalogKvKey,
        JSON.stringify({
          pools: state.pools,
          catalogUpdatedAtMs: state.catalogUpdatedAtMs,
          deprecatedModels: state.deprecatedModels,
          learnedRpdCaps: state.learnedRpdCaps
        }),
        { expirationTtl: 60 * 60 * 24 * 8 }
      )
    ]);
  } catch {
  }
}
__name(saveWorkerQuotaState, "saveWorkerQuotaState");
async function callGeminiSinglePass(env2, {
  systemPrompt,
  userPrompt,
  thinkingLevel = "XHIGH",
  jsonMode = false,
  useGoogleSearch = true,
  pool = "premier",
  team = null,
  maxOutputTokens = 2048
}) {
  const apiKey = String(env2.GEMINI_NFL_API_KEY || env2.GEMINI_API_KEY || "").trim();
  if (!apiKey) return { ok: false, status: 503, error: "GEMINI_NFL_API_KEY not configured" };
  const isPriorityTeam = team?.abbr === "SF";
  const estTokens = estimateGeminiCallTokens(userPrompt, systemPrompt, maxOutputTokens);
  const { state: quotaState, kvKey, catalogKvKey } = await loadAndRefreshWorkerQuotaState(env2, apiKey);
  const attempted = /* @__PURE__ */ new Set();
  let lastError = "All Gemini cascade tiers exhausted or reserved";
  let stateDirty = false;
  try {
    for (let step = 0; step < 6; step += 1) {
      const poolList = (quotaState.pools?.[pool] || [PRIMARY_GEMINI_REASONING_MODEL]).filter(
        (m) => !attempted.has(m)
      );
      if (poolList.length === 0) break;
      const slotRes = await withWorkerQuotaLock(async () => {
        const picked = selectBestAvailableModel(quotaState, {
          pool,
          isPriorityTeam,
          estimatedTokens: estTokens,
          nowMs: Date.now(),
          config: DEFAULT_GEMINI_QUOTA_CONFIG,
          preferredModels: poolList
        });
        if (!picked.ok || !picked.modelId) return { ok: false, reason: picked.reason };
        if (picked.waitMs > 16e3) return { ok: false, skipModel: picked.modelId };
        if (picked.waitMs > 0) await new Promise((r) => setTimeout(r, picked.waitMs));
        const reservationId = reserveGeminiQuotaSlot(quotaState, {
          modelId: picked.modelId,
          estimatedTokens: estTokens,
          nowMs: Date.now()
        });
        return { ok: true, modelId: picked.modelId, reservationId };
      });
      if (!slotRes.ok) {
        if (slotRes.skipModel) {
          attempted.add(slotRes.skipModel);
          continue;
        }
        lastError = slotRes.reason || lastError;
        break;
      }
      const model = slotRes.modelId;
      let activeReservationId = slotRes.reservationId;
      attempted.add(model);
      const primaryThinking = buildGeminiThinkingConfig(model, { preferredThinkingLevel: thinkingLevel });
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const trySearchFirst = Boolean(
        useGoogleSearch && !jsonMode && isSearchGroundingAllowed(quotaState, Date.now())
      );
      const attempts = [];
      if (trySearchFirst) {
        attempts.push({ withSearch: true, thinkingConfig: primaryThinking });
        attempts.push({ withSearch: false, thinkingConfig: primaryThinking });
      } else {
        attempts.push({ withSearch: false, thinkingConfig: primaryThinking });
      }
      if (primaryThinking?.thinkingLevel === "XHIGH") {
        attempts.push({ withSearch: false, thinkingConfig: { thinkingLevel: "HIGH" } });
      }
      for (let idx = 0; idx < attempts.length; idx++) {
        const { withSearch, thinkingConfig } = attempts[idx];
        const attemptTimeoutMs = withSearch ? 15e3 : thinkingConfig?.thinkingLevel === "XHIGH" ? 55e3 : 28e3;
        try {
          const res = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              ...withSearch ? { tools: [{ google_search: {} }] } : {},
              generationConfig: {
                temperature: 0.18,
                maxOutputTokens,
                ...jsonMode && !withSearch ? { responseMimeType: "application/json" } : {},
                ...thinkingConfig ? { thinkingConfig } : {}
              },
              contents: [{ role: "user", parts: [{ text: String(userPrompt).slice(0, 24e3) }] }]
            }),
            signal: AbortSignal.timeout(attemptTimeoutMs)
          });
          if (!res.ok) {
            const errSnippet = (await res.text().catch(() => "")).slice(0, 180);
            lastError = `${model} (${withSearch ? "search" : "direct"}, HTTP ${res.status}): ${errSnippet || res.statusText}`;
            recordGeminiCallOutcome(quotaState, {
              modelId: model,
              status: res.status,
              ok: false,
              estimatedTokens: estTokens,
              isPriorityTeam,
              usedSearch: withSearch,
              reservationId: activeReservationId,
              nowMs: Date.now()
            });
            activeReservationId = null;
            stateDirty = true;
            if (withSearch && (res.status === 400 || res.status === 403 || res.status === 429 || res.status >= 500)) continue;
            if (!withSearch && res.status === 400 && thinkingConfig?.thinkingLevel === "XHIGH") continue;
            break;
          }
          const json = await res.json();
          const parts = json?.candidates?.[0]?.content?.parts || [];
          const text = parts.filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("").trim();
          if (!text) continue;
          const actualTokens = Number(json?.usageMetadata?.totalTokenCount) || estTokens;
          recordGeminiCallOutcome(quotaState, {
            modelId: model,
            status: 200,
            ok: true,
            actualTokens,
            estimatedTokens: estTokens,
            isPriorityTeam,
            usedSearch: withSearch,
            reservationId: activeReservationId,
            nowMs: Date.now()
          });
          activeReservationId = null;
          if (trySearchFirst && !withSearch) {
            markSearchGroundingUnavailableToday(quotaState, Date.now());
          }
          stateDirty = true;
          return {
            ok: true,
            modelUsed: model,
            thinkingLevelUsed: thinkingConfig?.thinkingLevel || resolveGeminiThinkingLevelLabel(model, thinkingLevel),
            grounded: withSearch,
            rawText: text
          };
        } catch (err) {
          lastError = `${model} (${withSearch ? "search" : "direct"}): ${err?.message || String(err)}`;
          if (withSearch || thinkingConfig?.thinkingLevel === "XHIGH") continue;
          break;
        }
      }
    }
    const overflowKey = String(env2.GEMINI_OVERFLOW_API_KEY || "").trim();
    if (overflowKey && overflowKey !== apiKey) {
      const monthKey = getQuotaPacificDateKey(Date.now()).slice(0, 7);
      const dayKey = getQuotaPacificDateKey(Date.now());
      const overflowKvKey = `gemini:overflow:v1:${monthKey}`;
      const capUsd = Math.min(2, Math.max(0.05, Number(env2.GEMINI_OVERFLOW_MONTHLY_CAP_USD) || 0.5));
      const dailyCap = Math.min(50, Math.max(1, Number(env2.GEMINI_OVERFLOW_DAILY_CALLS_CAP) || 25));
      let ovState = { monthKey, dayKey, monthlySpendUsd: 0, monthlyCalls: 0, dailyCalls: 0, autoPaused: false };
      if (env2?.SHARED_CACHE) {
        try {
          const storedOv = await env2.SHARED_CACHE.get(overflowKvKey, "json");
          if (storedOv && storedOv.monthKey === monthKey) {
            ovState = {
              ...ovState,
              ...storedOv,
              dailyCalls: storedOv.dayKey === dayKey ? Number(storedOv.dailyCalls) || 0 : 0,
              dayKey
            };
          }
        } catch {
        }
      }
      const allowedOverflowModel = (quotaState.pools?.[pool] || [PRIMARY_GEMINI_REASONING_MODEL]).find(
        (m) => /^gemini-(?:\d+(?:\.\d+)?)-(?:hydrogen|flash|flash-lite|distill)/i.test(m) && !/\b(pro|carbon|argon|neon)\b/i.test(m)
      ) || (pool === "lite" ? "gemini-3.5-flash-lite" : "gemini-3.8-flash");
      if (!ovState.autoPaused && ovState.monthlySpendUsd < capUsd && ovState.dailyCalls < dailyCap) {
        try {
          const ovThinking = buildGeminiThinkingConfig(allowedOverflowModel, {
            preferredThinkingLevel: thinkingLevel === "XHIGH" ? "HIGH" : thinkingLevel
          });
          const ovEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${allowedOverflowModel}:generateContent?key=${encodeURIComponent(overflowKey)}`;
          const ovRes = await fetch(ovEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              generationConfig: {
                temperature: 0.18,
                maxOutputTokens,
                ...jsonMode ? { responseMimeType: "application/json" } : {},
                ...ovThinking ? { thinkingConfig: ovThinking } : {}
              },
              contents: [{ role: "user", parts: [{ text: String(userPrompt).slice(0, 24e3) }] }]
            }),
            signal: AbortSignal.timeout(28e3)
          });
          if (ovRes.status === 402) {
            ovState.autoPaused = true;
            if (env2?.SHARED_CACHE) {
              await env2.SHARED_CACHE.put(overflowKvKey, JSON.stringify(ovState), { expirationTtl: 60 * 60 * 24 * 35 }).catch(() => {
              });
            }
          } else if (ovRes.ok) {
            const ovJson = await ovRes.json();
            const ovParts = ovJson?.candidates?.[0]?.content?.parts || [];
            const ovText = ovParts.filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("").trim();
            const usage = ovJson?.usageMetadata || {};
            const inTok = Number(usage.promptTokenCount) || estTokens;
            const outTok = (Number(usage.candidatesTokenCount) || 0) + (Number(usage.thoughtsTokenCount) || 0) || Math.max(128, Math.ceil(ovText.length / 4));
            const isLiteOv = /\blite\b/i.test(allowedOverflowModel);
            const callUsd = inTok / 1e6 * (isLiteOv ? 0.12 : 0.35) + outTok / 1e6 * (isLiteOv ? 0.48 : 1.5);
            ovState.monthlyCalls += 1;
            ovState.dailyCalls += 1;
            ovState.monthlySpendUsd = Number((ovState.monthlySpendUsd + callUsd).toFixed(6));
            if (ovState.monthlySpendUsd >= capUsd) ovState.autoPaused = true;
            if (env2?.SHARED_CACHE) {
              await env2.SHARED_CACHE.put(overflowKvKey, JSON.stringify(ovState), { expirationTtl: 60 * 60 * 24 * 35 }).catch(() => {
              });
            }
            if (ovText) {
              return {
                ok: true,
                modelUsed: allowedOverflowModel,
                thinkingLevelUsed: ovThinking?.thinkingLevel || resolveGeminiThinkingLevelLabel(allowedOverflowModel, "HIGH"),
                grounded: false,
                usedOverflow: true,
                rawText: ovText
              };
            }
          }
        } catch {
        }
      }
    }
    return { ok: false, status: 502, error: lastError };
  } finally {
    if (stateDirty) {
      await saveWorkerQuotaState(env2, kvKey, catalogKvKey, quotaState);
    }
  }
}
__name(callGeminiSinglePass, "callGeminiSinglePass");
async function handleCachedEdgeGet(request, teamAbbr, cacheTtlSec, fetcherFn, corsHeaders = null) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const scopedUrl = new URL(request.url);
  if (teamAbbr) scopedUrl.searchParams.set("__team", String(teamAbbr).toUpperCase());
  const cacheKey = new Request(scopedUrl.toString(), { method: "GET" });
  const applyFreshCors = /* @__PURE__ */ __name((baseResp) => {
    if (!corsHeaders || !baseResp) return baseResp;
    const out = new Response(baseResp.body, baseResp);
    for (const [k, v] of Object.entries(corsHeaders)) {
      out.headers.set(k, v);
    }
    return out;
  }, "applyFreshCors");
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return applyFreshCors(hit);
  }
  const resp = await fetcherFn();
  if (cache && resp && resp.ok) {
    const customTtl = Number(resp.headers.get("X-Edge-TTL"));
    const effectiveTtl = Number.isFinite(customTtl) && customTtl > 0 ? Math.round(customTtl) : cacheTtlSec;
    const cloned = new Response(resp.body, resp);
    cloned.headers.set("Cache-Control", `public, max-age=${effectiveTtl}`);
    await cache.put(cacheKey, cloned.clone());
    return applyFreshCors(cloned);
  }
  return applyFreshCors(resp);
}
__name(handleCachedEdgeGet, "handleCachedEdgeGet");
function shouldAdvanceLatestBriefPointer(existingLatest = null, incoming = null) {
  if (!incoming || typeof incoming !== "object") return false;
  if (!existingLatest || typeof existingLatest !== "object") return true;
  const exCycle = String(existingLatest.cycleKey || "");
  const inCycle = String(incoming.cycleKey || "");
  const exDate = exCycle.slice(0, 10);
  const inDate = inCycle.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(exDate) && /^\d{4}-\d{2}-\d{2}$/.test(inDate)) {
    if (inDate < exDate) return false;
    if (inDate === exDate && /@postgame-/i.test(exCycle) && !/@postgame-/i.test(inCycle)) {
      return false;
    }
  }
  const exGenMs = existingLatest.generatedAt ? Date.parse(existingLatest.generatedAt) : NaN;
  const inGenMs = incoming.generatedAt ? Date.parse(incoming.generatedAt) : NaN;
  if (Number.isFinite(exGenMs) && Number.isFinite(inGenMs) && inGenMs < exGenMs - 6e4) {
    return false;
  }
  return true;
}
__name(shouldAdvanceLatestBriefPointer, "shouldAdvanceLatestBriefPointer");
function resolveMatchupIntelSlot(team = null, datePt = "", nowMs = Date.now()) {
  if (String(team?.abbr || "").toUpperCase() === "SF") {
    return String(datePt || new Date(nowMs).toISOString().slice(0, 10)).replace(/[^0-9-]/g, "");
  }
  try {
    const tz = team?.timezone || "America/Los_Angeles";
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      weekday: "short",
      hour: "numeric",
      hour12: false
    }).formatToParts(new Date(nowMs));
    const wd = parts.find((p) => p.type === "weekday")?.value || "";
    const hr = Number(parts.find((p) => p.type === "hour")?.value || 0);
    if (wd === "Sat" || wd === "Sun" || wd === "Fri" && hr >= 13) {
      return "fri-final";
    }
    return "tue-preview";
  } catch {
    const d = new Date(nowMs - 8 * 36e5).getUTCDay();
    return d === 5 || d === 6 || d === 0 ? "fri-final" : "tue-preview";
  }
}
__name(resolveMatchupIntelSlot, "resolveMatchupIntelSlot");
function decodeWorkerXml(str = "") {
  return stripHtmlAndDecodeEntities(str);
}
__name(decodeWorkerXml, "decodeWorkerXml");
var AMBIGUOUS_NFL_SURNAMES = /* @__PURE__ */ new Set([
  "allen",
  "bell",
  "brown",
  "campbell",
  "clark",
  "cole",
  "cook",
  "davis",
  "ford",
  "gray",
  "green",
  "hall",
  "harris",
  "hill",
  "jackson",
  "johnson",
  "jones",
  "king",
  "lee",
  "lewis",
  "long",
  "martin",
  "miller",
  "moore",
  "morris",
  "reed",
  "ross",
  "smith",
  "taylor",
  "thomas",
  "walker",
  "ward",
  "west",
  "white",
  "williams",
  "wilson",
  "wood",
  "wright",
  "young"
]);
function buildActiveTeamGameDayMatchers(liveSummaryJson = null, team = null, rosterPlayers = []) {
  const fullNames = /* @__PURE__ */ new Set();
  const uniqueSurnames = /* @__PURE__ */ new Set();
  const handleProfiles = [];
  const seenProfileKeys = /* @__PURE__ */ new Set();
  const teamAbbrUpper = String(team?.abbr || "").toUpperCase();
  const teamEspnIdStr = String(team?.espnId || "");
  const oppAbbrs = /* @__PURE__ */ new Set();
  const addName = /* @__PURE__ */ __name((rawName, jerseyRaw = "") => {
    const clean = String(rawName || "").trim().replace(/\s+/g, " ");
    if (clean.length < 5) return;
    const fullLow = clean.toLowerCase();
    fullNames.add(fullLow);
    const stripped = clean.replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, "").trim();
    const parts = stripped.split(/\s+/).filter(Boolean);
    const first = (parts[0] || "").replace(/[^a-zA-Z]/g, "").toLowerCase();
    const last = (parts[parts.length - 1] || "").toLowerCase().replace(/[^a-z'-]/g, "");
    const compactLast = last.replace(/[^a-z]/g, "");
    const compoundTail = parts.length >= 3 && /^(st\.?|de|la|le|van|von|mc|mac)$/i.test(parts[parts.length - 2]) ? `${parts[parts.length - 2]}${parts[parts.length - 1]}`.replace(/[^a-z]/gi, "").toLowerCase() : "";
    const hyphenParts = last.includes("-") ? last.split("-").map((s) => s.replace(/[^a-z]/g, "")).filter((s) => s.length >= 5) : [];
    if (last.length >= 4 && !AMBIGUOUS_NFL_SURNAMES.has(last)) {
      uniqueSurnames.add(last);
    }
    const key = `${first}|${compactLast}`;
    if (compactLast.length >= 4 && !seenProfileKeys.has(key)) {
      seenProfileKeys.add(key);
      handleProfiles.push({
        first,
        last,
        compactLast,
        compoundTail,
        hyphenParts,
        compactFull: `${first}${compoundTail || compactLast}`,
        jersey: String(jerseyRaw || "").replace(/[^0-9]/g, ""),
        isAmbiguous: AMBIGUOUS_NFL_SURNAMES.has(last)
      });
    }
  }, "addName");
  for (const p of Array.isArray(rosterPlayers) ? rosterPlayers : []) {
    if (p?.name) addName(p.name, p.jersey || "");
  }
  if (liveSummaryJson && typeof liveSummaryJson === "object") {
    const comps = liveSummaryJson?.header?.competitions?.[0]?.competitors || [];
    for (const c of comps) {
      const ab = String(c?.team?.abbreviation || "").toUpperCase();
      if (ab && ab !== teamAbbrUpper) oppAbbrs.add(ab);
    }
    for (const tb of Array.isArray(liveSummaryJson?.boxscore?.players) ? liveSummaryJson.boxscore.players : []) {
      const ab = String(tb?.team?.abbreviation || "").toUpperCase();
      const id = String(tb?.team?.id || "");
      if (teamAbbrUpper && ab === teamAbbrUpper || teamEspnIdStr && id === teamEspnIdStr) {
        for (const statGrp of Array.isArray(tb.statistics) ? tb.statistics : []) {
          for (const ath of Array.isArray(statGrp?.athletes) ? statGrp.athletes : []) {
            addName(ath?.athlete?.displayName || ath?.athlete?.fullName || "", ath?.athlete?.jersey || "");
          }
        }
      }
    }
    for (const sp of Array.isArray(liveSummaryJson?.scoringPlays) ? liveSummaryJson.scoringPlays : []) {
      const ab = String(sp?.team?.abbreviation || "").toUpperCase();
      const id = String(sp?.team?.id || "");
      if (teamAbbrUpper && ab === teamAbbrUpper || teamEspnIdStr && id === teamEspnIdStr) {
        const txt = String(sp?.text || "");
        for (const m of txt.matchAll(/\b([A-Z][a-z'’-]{1,16}\s+[A-Z][A-Za-z'’-]{2,20})\b/g)) {
          addName(m[1]);
        }
      }
    }
  }
  return { fullNames, uniqueSurnames, handleProfiles, oppAbbrs };
}
__name(buildActiveTeamGameDayMatchers, "buildActiveTeamGameDayMatchers");
function matchesDynamicPlayerHandle(relevanceBlob = "", handleProfiles = []) {
  if (!relevanceBlob || !Array.isArray(handleProfiles) || handleProfiles.length === 0) return false;
  const atHandles = [...String(relevanceBlob).toLowerCase().matchAll(/@([a-z0-9_]{3,25})\b/g)].map((m) => m[1]);
  if (atHandles.length === 0) return false;
  for (const h of atHandles) {
    const hAlpha = h.replace(/[^a-z]/g, "");
    for (const prof of handleProfiles) {
      if (prof.compactFull.length >= 7 && hAlpha.includes(prof.compactFull)) return true;
      if (prof.compoundTail && prof.compoundTail.length >= 6 && hAlpha.includes(prof.compoundTail) || prof.hyphenParts.some((hp) => hp.length >= 6 && hAlpha.includes(hp))) {
        return true;
      }
      if (prof.compactLast.length >= 5 && hAlpha.includes(prof.compactLast)) {
        if (!prof.isAmbiguous || prof.first && (hAlpha.startsWith(prof.first[0]) || h.includes(`_${prof.first[0]}`) || prof.jersey && h.endsWith(prof.jersey))) {
          return true;
        }
      }
      if (prof.compactLast.length === 4 && hAlpha.includes(prof.compactLast)) {
        const hasFirstInit = Boolean(
          prof.first && new RegExp(`^[a-z]{0,2}${prof.first[0]}[a-z_]*${prof.compactLast}`).test(h)
        );
        const hasJersey = Boolean(prof.jersey && h.endsWith(prof.jersey));
        if (hasFirstInit || hasJersey && !prof.isAmbiguous) return true;
      }
    }
  }
  return false;
}
__name(matchesDynamicPlayerHandle, "matchesDynamicPlayerHandle");
var WORKER_NATIONAL_FILM_X_SPECS = Object.freeze([
  { handle: "BaldyNFL", isLeagueAccount: true, isBeatOrFilmAccount: true, allowLeagueWideFilmCharts: false },
  { handle: "FB_FilmAnalysis", isLeagueAccount: true, isBeatOrFilmAccount: true, allowLeagueWideFilmCharts: false },
  { handle: "BrandonThornNFL", isLeagueAccount: true, isBeatOrFilmAccount: true, allowLeagueWideFilmCharts: false },
  { handle: "throwthedamball", isLeagueAccount: true, isBeatOrFilmAccount: true, allowLeagueWideFilmCharts: true },
  { handle: "ghatz_28", isLeagueAccount: true, isBeatOrFilmAccount: true, allowLeagueWideFilmCharts: true }
]);
var WORKER_NATIONAL_OUTLET_IDS = /* @__PURE__ */ new Set(["espn_national", "nfl_network", "national_film", "overthecap"]);
var WORKER_NATIONAL_HANDLE_SET = /* @__PURE__ */ new Set([
  "adamschefter",
  "rapsheet",
  "tompelissero",
  "mikegarafolo",
  "dmrussini",
  "jfowlerespn",
  "albertbreer",
  "fieldyates",
  "schultz_report",
  "dangrazianoespn",
  "jason_otc",
  "stephania_espn",
  "dpbrugler",
  "movethesticks",
  "baldynfl",
  "brandonthornnfl",
  "fb_filmanalysis",
  "qbklass",
  "kurt13warner",
  "danorlovsky7",
  "collinsworthpff",
  "throwthedamball",
  "ghatz_28",
  "tejfbanalytics",
  "sumersports",
  "pff_moo",
  "nate_tice",
  "benjaminsolak",
  "minakimes",
  "brettkollmann",
  "theqbschool",
  "pff",
  "nextgenstats",
  "fball_insights",
  "benbbaldwin",
  "sethwalder",
  "nfl",
  "espnnfl",
  "nflnetwork"
]);
function selectEdgeLiveWireXSpecs(team, reportersJson = null, maxLocal = 4) {
  const officialLow = String(OFFICIAL_TEAM_X_HANDLES[team?.abbr] || "").toLowerCase();
  const seen = new Set(officialLow ? [officialLow] : []);
  for (const ns of WORKER_NATIONAL_FILM_X_SPECS) seen.add(ns.handle.toLowerCase());
  const localSpecs = [];
  const reps = Array.isArray(reportersJson?.reporters) ? reportersJson.reporters : [];
  const localReps = reps.filter((r) => {
    if (!r || r.isPodiumSubject || r.scope === "national") return false;
    if (WORKER_NATIONAL_OUTLET_IDS.has(String(r.outletId || ""))) return false;
    if (["national_insider", "draft", "injury_analyst", "official"].includes(String(r.category || "").toLowerCase())) return false;
    const h = String(r.handle || "").replace(/^@/, "").trim().toLowerCase();
    return Boolean(h && !WORKER_NATIONAL_HANDLE_SET.has(h));
  });
  const isFilm = /* @__PURE__ */ __name((r) => ["film", "film_analyst", "analytics"].includes(String(r.category || "").toLowerCase()) || /all[- ]?22|film|tape|scheme|analytics|trench/i.test(`${r.role || ""} ${r.styleTag || ""}`), "isFilm");
  const isClip = /* @__PURE__ */ __name((r) => ["video_pod", "audio_beat"].includes(String(r.category || "").toLowerCase()) || /clip|video|pod|highlight/i.test(`${r.role || ""} ${r.styleTag || ""}`), "isClip");
  const scoreDesc = /* @__PURE__ */ __name((a, b) => (Number(b.baseScore) || 85) - (Number(a.baseScore) || 85), "scoreDesc");
  const prioritized = [
    ...localReps.filter(isFilm).sort(scoreDesc).slice(0, 2),
    ...localReps.filter((r) => !isFilm(r) && isClip(r)).sort(scoreDesc).slice(0, 1),
    ...localReps.filter((r) => !isFilm(r) && !isClip(r)).sort((a, b) => (Number(a.trustTier) || 2) - (Number(b.trustTier) || 2) || scoreDesc(a, b)),
    ...localReps.filter(isFilm).sort(scoreDesc).slice(2)
  ];
  for (const r of prioritized) {
    if (localSpecs.length >= maxLocal) break;
    const rawH = r.id === "jonnydel" ? "SulligentHUB" : String(r.handle || "").replace(/^@/, "").trim();
    if (!rawH || !/^[A-Za-z0-9_]{2,25}$/.test(rawH)) continue;
    const low = rawH.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    localSpecs.push({
      handle: rawH,
      isLeagueAccount: false,
      isBeatOrFilmAccount: true,
      allowLeagueWideFilmCharts: false
    });
  }
  return [...localSpecs, ...WORKER_NATIONAL_FILM_X_SPECS];
}
__name(selectEdgeLiveWireXSpecs, "selectEdgeLiveWireXSpecs");
function parseOfficialXSyndicationTimelineHtml(html = "", {
  handle = "49ers",
  team = null,
  isLeagueAccount = false,
  isBeatOrFilmAccount = false,
  allowLeagueWideFilmCharts = false,
  liveMode = false,
  teamMentionRe = null,
  gameDayMatchers = null,
  nowMs = Date.now(),
  maxAgeHours = 72,
  maxItems = 14
} = {}) {
  if (!html || typeof html !== "string") return [];
  const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!nextDataMatch) return [];
  let parsed = null;
  try {
    parsed = JSON.parse(nextDataMatch[1]);
  } catch {
    return [];
  }
  const entries = parsed?.props?.pageProps?.timeline?.entries || [];
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const maxAgeMs = maxAgeHours * 36e5;
  const teamAbbrUpper = String(team?.abbr || "").toUpperCase();
  const teamXHandle = OFFICIAL_TEAM_X_HANDLES[teamAbbrUpper] || handle;
  const teamHashtags = (TEAM_CANONICAL_HASHTAGS[teamAbbrUpper] || []).map((h) => String(h).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).filter(Boolean);
  const teamHandleRe = new RegExp(
    `(?:[@#]${String(teamXHandle).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b${teamHashtags.length ? `|#(?:${teamHashtags.join("|")})\\b` : ""})`,
    "i"
  );
  const abbrEsc = String(team?.abbr || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const oppMatchupHashtagRe = abbrEsc && gameDayMatchers?.oppAbbrs?.size ? new RegExp(
    `#(?:${[...gameDayMatchers.oppAbbrs].map((o) => {
      const oe = o.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return `${oe}vs${abbrEsc}|${abbrEsc}vs${oe}`;
    }).join("|")})\\b`,
    "i"
  ) : null;
  const pickBestMp4FromTweet = /* @__PURE__ */ __name((tw) => {
    const ownMedia = [
      ...Array.isArray(tw?.extended_entities?.media) ? tw.extended_entities.media : [],
      ...Array.isArray(tw?.entities?.media) ? tw.entities.media : []
    ];
    const mediaSources = ownMedia.length > 0 ? ownMedia : [
      ...Array.isArray(tw?.quoted_status?.extended_entities?.media) ? tw.quoted_status.extended_entities.media : [],
      ...Array.isArray(tw?.retweeted_status?.extended_entities?.media) ? tw.retweeted_status.extended_entities.media : []
    ];
    const vidMedia = mediaSources.find((m) => m && (m.type === "video" || m.type === "animated_gif") && m.video_info?.variants);
    const photoUrls = [];
    const seenPhotos = /* @__PURE__ */ new Set();
    for (const m of mediaSources) {
      if (photoUrls.length >= 4) break;
      if (!m || m.type !== "photo") continue;
      const u = String(m.media_url_https || "").trim();
      if (!u || !u.startsWith("https://") || seenPhotos.has(u)) continue;
      seenPhotos.add(u);
      photoUrls.push(u);
    }
    const photoMedia = mediaSources.find((m) => m && m.media_url_https);
    if (!vidMedia) {
      const thumbUrl2 = photoUrls[0] || String(photoMedia?.media_url_https || "");
      return {
        mp4Url: "",
        isAnimatedGif: false,
        durationMs: 0,
        thumbUrl: thumbUrl2,
        imageUrls: photoUrls,
        isPhoto: Boolean(thumbUrl2)
      };
    }
    const mp4Variants = (Array.isArray(vidMedia.video_info.variants) ? vidMedia.video_info.variants : []).filter(
      (v) => (v?.content_type === "video/mp4" || v?.type === "video/mp4") && /^https:\/\/video\.twimg\.com\//i.test(String(v?.url || v?.src || ""))
    ).sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
    const crispMobile = mp4Variants.find((v) => (Number(v.bitrate) || 0) > 0 && Number(v.bitrate) <= 24e5) || mp4Variants[0];
    const mp4Url = String(crispMobile?.url || crispMobile?.src || "");
    const isAnimatedGif = Boolean(mp4Url && (vidMedia.type === "animated_gif" || /\/tweet_video\//i.test(mp4Url)));
    const thumbUrl = String(vidMedia.media_url_https || photoUrls[0] || photoMedia?.media_url_https || "");
    return {
      mp4Url,
      isAnimatedGif,
      durationMs: Number(vidMedia.video_info?.duration_millis || 0),
      thumbUrl,
      imageUrls: photoUrls.filter((u) => u !== thumbUrl),
      isPhoto: false
    };
  }, "pickBestMp4FromTweet");
  const tweets = entries.filter((e) => e?.type === "tweet" && e?.content?.tweet).map((e) => e.content.tweet).sort((a, b) => (Date.parse(b.created_at || "") || 0) - (Date.parse(a.created_at || "") || 0));
  const results = [];
  const seenIds = /* @__PURE__ */ new Set();
  for (const tw of tweets) {
    if (results.length >= maxItems) break;
    const idStr = String(tw.id_str || tw.id || "").trim();
    if (!idStr || seenIds.has(idStr)) continue;
    const pubMs = Date.parse(tw.created_at || "");
    if (!Number.isFinite(pubMs) || nowMs - pubMs > maxAgeMs) continue;
    const rawText = normalizeMultilineSocialText(
      decodeHtmlEntities(String(tw.full_text || tw.text || "")).replace(/https?:\/\/t\.co\/[A-Za-z0-9]+/gi, "")
    );
    const quotedText = normalizeMultilineSocialText(
      decodeHtmlEntities(String(tw.quoted_status?.full_text || tw.quoted_status?.text || "")).replace(
        /https?:\/\/t\.co\/[A-Za-z0-9]+/gi,
        ""
      )
    );
    const { mp4Url, isAnimatedGif, durationMs, thumbUrl, imageUrls, isPhoto } = pickBestMp4FromTweet(tw);
    const caption = rawText || quotedText;
    if (!caption || caption.length < (mp4Url || thumbUrl ? 6 : 12) && !mp4Url) continue;
    const expandedTweetUrls = [
      ...Array.isArray(tw?.entities?.urls) ? tw.entities.urls.map((u) => u?.expanded_url || u?.unwound_url || "") : [],
      ...Array.isArray(tw?.quoted_status?.entities?.urls) ? tw.quoted_status.entities.urls.map((u) => u?.expanded_url || u?.unwound_url || "") : []
    ].filter(Boolean);
    if (isPromotionalAdvertisement({
      type: mp4Url ? "video" : "tweet",
      title: caption,
      fullText: caption,
      summary: quotedText && quotedText !== caption ? quotedText : "",
      expandedUrls: expandedTweetUrls
    })) {
      continue;
    }
    const relevanceBlob = `${caption} ${quotedText}`;
    let isLeagueWideFilmChart = false;
    let filmOnlyScope = false;
    if (isLeagueAccount) {
      const relLower = relevanceBlob.toLowerCase();
      let matchesTeam = teamMentionRe && teamMentionRe.test(relevanceBlob) || teamHandleRe.test(relevanceBlob) || Boolean(oppMatchupHashtagRe && oppMatchupHashtagRe.test(relevanceBlob));
      if (!matchesTeam && gameDayMatchers) {
        for (const fn of gameDayMatchers.fullNames) {
          if (relLower.includes(fn)) {
            matchesTeam = true;
            break;
          }
        }
        if (!matchesTeam && gameDayMatchers.handleProfiles?.length) {
          matchesTeam = matchesDynamicPlayerHandle(relevanceBlob, gameDayMatchers.handleProfiles);
        }
        if (!matchesTeam) {
          for (const sn of gameDayMatchers.uniqueSurnames) {
            if (new RegExp(`\\b${sn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(relevanceBlob)) {
              matchesTeam = true;
              break;
            }
          }
        }
      }
      if (!matchesTeam) {
        if (allowLeagueWideFilmCharts && isLeagueWideFilmAnalyticsTweet(
          {
            title: caption,
            fullText: caption,
            summary: quotedText,
            authorHandle: `@${tw.user?.screen_name || handle}`,
            imageUrl: thumbUrl,
            videoStreamUrl: mp4Url,
            publishedAt: new Date(pubMs).toISOString()
          },
          team,
          { nowMs }
        )) {
          isLeagueWideFilmChart = true;
          filmOnlyScope = true;
        } else {
          continue;
        }
      }
    }
    const screenName = String(tw.user?.screen_name || handle).trim();
    const postUrl = `https://x.com/${screenName}/status/${idStr}`;
    const hasVideo = Boolean(mp4Url && (isAnimatedGif || durationMs === 0 || durationMs >= 3500));
    const durFmt = !isAnimatedGif && durationMs >= 4e3 ? `${Math.floor(durationMs / 6e4)}:${String(Math.round(durationMs % 6e4 / 1e3)).padStart(2, "0")}` : "";
    const isHighlightVideo = hasVideo && (isAnimatedGif || durationMs >= 4e3 || durationMs === 0 || isLeagueAccount || liveMode);
    seenIds.add(idStr);
    results.push({
      id: `x_tl_${screenName.toLowerCase()}_${idStr}`,
      type: hasVideo && !isBeatOrFilmAccount ? "video" : "tweet",
      title: caption.slice(0, 320),
      fullText: caption,
      summary: quotedText && quotedText !== caption ? quotedText.slice(0, 220) : "",
      url: postUrl,
      imageUrl: /^https:\/\//i.test(thumbUrl) ? thumbUrl : "",
      ...Array.isArray(imageUrls) && imageUrls.length > (hasVideo ? 0 : 1) ? { imageUrls } : {},
      videoStreamUrl: hasVideo ? mp4Url : void 0,
      isAnimatedGif: isAnimatedGif || void 0,
      isHighlightClip: isHighlightVideo,
      isLiveGameHighlight: Boolean(hasVideo && liveMode),
      hasInlineChartImage: Boolean(
        Array.isArray(imageUrls) && imageUrls.length > 1 || isPhoto && (isLeagueWideFilmChart || allowLeagueWideFilmCharts || isBeatOrFilmAccount)
      ) || void 0,
      isLeagueWideFilmChart: isLeagueWideFilmChart || void 0,
      filmOnlyScope: filmOnlyScope || void 0,
      duration: durFmt || void 0,
      embeddable: true,
      outletId: isBeatOrFilmAccount ? "x_beat" : isLeagueAccount ? "nfl_official" : `${team?.slug || "team"}_official`,
      outletName: isBeatOrFilmAccount ? "X Beat" : isLeagueAccount ? "NFL Official" : `@${screenName} Official`,
      author: isLeagueAccount && !isBeatOrFilmAccount ? "NFL" : decodeHtmlEntities(tw.user?.name || team?.fullName || `@${screenName}`),
      authorHandle: `@${screenName}`,
      authorProfileUrl: `https://x.com/${screenName}`,
      trustTier: isBeatOrFilmAccount ? 2 : 1,
      publishedAt: new Date(Math.min(nowMs, pubMs)).toISOString()
    });
  }
  return results;
}
__name(parseOfficialXSyndicationTimelineHtml, "parseOfficialXSyndicationTimelineHtml");
var KEY_VAULT_RATE_LIMIT = /* @__PURE__ */ new Map();
function checkKeyVaultRateLimit(request) {
  const ip = String(request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "local").split(",")[0].trim() || "local";
  const now = Date.now();
  const windowMs = 6e4;
  const maxReq = 30;
  const prev = KEY_VAULT_RATE_LIMIT.get(ip);
  if (!prev || now - prev.startMs >= windowMs) {
    if (KEY_VAULT_RATE_LIMIT.size > 500) {
      KEY_VAULT_RATE_LIMIT.clear();
    }
    KEY_VAULT_RATE_LIMIT.set(ip, { startMs: now, count: 1 });
    return true;
  }
  if (prev.count >= maxReq) return false;
  prev.count += 1;
  return true;
}
__name(checkKeyVaultRateLimit, "checkKeyVaultRateLimit");
function isAllowedKeyVaultRequest(request, host) {
  const cleanHost = String(host || "").toLowerCase();
  const hostOk = cleanHost === "localhost" || cleanHost === "127.0.0.1" || isNflHubHost(cleanHost) || isOfficialTeamHost(cleanHost) || /^(?:[a-z0-9-]+\.)?nfl-teams\.pages\.dev$/.test(cleanHost);
  if (!hostOk) return false;
  const origin = String(request.headers.get("Origin") || "").trim();
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const oHost = parsed.hostname.toLowerCase();
    if (parsed.protocol === "http:") return oHost === "localhost" || oHost === "127.0.0.1";
    if (parsed.protocol !== "https:") return false;
    return isNflHubHost(oHost) || isOfficialTeamHost(oHost) || /^(?:[a-z0-9-]+\.)?nfl-teams\.pages\.dev$/.test(oHost);
  } catch {
    return false;
  }
}
__name(isAllowedKeyVaultRequest, "isAllowedKeyVaultRequest");
var worker_default = {
  async fetch(request, env2, ctx) {
    const url = new URL(request.url);
    const host = getRequestHost(request, url);
    const hubHost = isNflHubHost(host);
    const explicitQueryTeam = resolveExplicitQueryTeam(url.search);
    const team = resolveTeamForRequest(request, url);
    const cors = buildCorsHeaders(request, team);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if ((request.method === "GET" || request.method === "HEAD") && (url.pathname === "/key-sync" || url.pathname === "/key-sync.html")) {
      if (!hubHost && host !== "localhost" && host !== "127.0.0.1") {
        return jsonResp({ error: "Not Found" }, 404, cors);
      }
      const vaultRes = await fetchStaticAssetNoRedirect(env2, "/key-sync", request, "/key-sync.html");
      if (vaultRes && vaultRes.ok) {
        const headers = new Headers(vaultRes.headers);
        headers.set("Content-Type", "text/html; charset=utf-8");
        headers.set("Content-Security-Policy", buildKeySyncCspHeader());
        headers.set("X-Content-Type-Options", "nosniff");
        headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
        headers.set("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
        return new Response(request.method === "HEAD" ? null : vaultRes.body, {
          status: 200,
          headers
        });
      }
      return jsonResp({ error: "Key sync vault not found" }, 404, cors);
    }
    if (url.pathname === "/api/key-vault") {
      if (!isAllowedKeyVaultRequest(request, host)) {
        return jsonResp({ error: "Forbidden origin" }, 403, cors, { "Cache-Control": "no-store" });
      }
      if (!checkKeyVaultRateLimit(request)) {
        return jsonResp({ error: "Rate limit exceeded" }, 429, cors, { "Cache-Control": "no-store" });
      }
      if (!env2.SHARED_CACHE) {
        return jsonResp({ error: "Vault storage unavailable" }, 503, cors, { "Cache-Control": "no-store" });
      }
      if (request.method === "GET") {
        const vaultId = String(url.searchParams.get("id") || "").trim().toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(vaultId)) {
          return jsonResp({ error: "Invalid vault id" }, 400, cors, { "Cache-Control": "no-store" });
        }
        const stored = await env2.SHARED_CACHE.get(`key_vault_v1:${vaultId}`, "json").catch(() => null);
        if (!stored || typeof stored !== "object" || !stored.iv || !stored.ct) {
          return jsonResp({ ok: true, found: false, payload: null }, 200, cors, { "Cache-Control": "no-store" });
        }
        return jsonResp(
          {
            ok: true,
            found: true,
            payload: { v: 1, iv: stored.iv, ct: stored.ct, t: Number(stored.t) || 0 }
          },
          200,
          cors,
          { "Cache-Control": "no-store" }
        );
      }
      if (request.method === "POST") {
        let body = null;
        try {
          body = await request.json();
        } catch {
          return jsonResp({ error: "Invalid JSON body" }, 400, cors, { "Cache-Control": "no-store" });
        }
        const vaultId = String(body?.id || "").trim().toLowerCase();
        const iv = String(body?.iv || "").trim();
        const ct = String(body?.ct || "").trim();
        const t = Number(body?.t || 0);
        if (!/^[a-f0-9]{64}$/.test(vaultId) || !/^[A-Za-z0-9_-]{16}$/.test(iv) || !/^[A-Za-z0-9_-]{24,1024}$/.test(ct) || !Number.isFinite(t) || t <= 0) {
          return jsonResp({ error: "Invalid encrypted vault payload" }, 400, cors, { "Cache-Control": "no-store" });
        }
        const kvKey = `key_vault_v1:${vaultId}`;
        const existing = await env2.SHARED_CACHE.get(kvKey, "json").catch(() => null);
        const existingTs = Number(existing?.t || 0);
        if (existing && Number.isFinite(existingTs) && existingTs > Math.floor(t)) {
          return jsonResp(
            { ok: true, preservedNewer: true, t: existingTs },
            200,
            cors,
            { "Cache-Control": "no-store" }
          );
        }
        const nextRecord = { v: 1, iv, ct, t: Math.floor(t) };
        await env2.SHARED_CACHE.put(kvKey, JSON.stringify(nextRecord), {
          expirationTtl: 365 * 86400
        });
        return jsonResp({ ok: true, preservedNewer: false, t: nextRecord.t }, 200, cors, {
          "Cache-Control": "no-store"
        });
      }
      return jsonResp({ error: "Method not allowed" }, 405, cors, { "Cache-Control": "no-store" });
    }
    if (request.method === "GET" && url.pathname === "/manifest.json") {
      return jsonResp(hubHost ? buildNflHubManifest() : buildDynamicManifest(team), 200, cors, {
        "Cache-Control": "public, max-age=300"
      });
    }
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/apple-touch-icon.png") {
      const iconPath = hubHost ? "/nfl-apple-touch-icon.png" : `/assets/teams/${team.slug}/apple-touch-icon.png`;
      if (env2.ASSETS) {
        const iconReq = new Request(new URL(iconPath, url.origin), request);
        const assetRes = await env2.ASSETS.fetch(iconReq);
        if (assetRes.ok) {
          const out = new Response(assetRes.body, assetRes);
          out.headers.set("Cache-Control", "public, max-age=86400");
          return out;
        }
      }
    }
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname.startsWith("/data/")) {
      if (env2.ASSETS) return env2.ASSETS.fetch(request);
      return jsonResp({ error: "Data asset not found" }, 404, cors);
    }
    if (request.method === "GET" && url.pathname === "/api/health") {
      return jsonResp(
        {
          ok: true,
          hubHost,
          entryMode: hubHost ? explicitQueryTeam ? "hub-team" : "hub-portal" : "team-subdomain",
          teamAbbr: team.abbr,
          teamSlug: team.slug,
          brandName: team.brandName,
          shortTitle: team.shortTitle,
          conference: team.conference,
          division: team.division,
          timezone: team.timezone,
          priorityTier: team.priorityTier,
          activeModel: PRIMARY_GEMINI_REASONING_MODEL,
          interactiveAiMode: "BYOK_REQUIRED",
          fleet: "all-32-nfl-teams"
        },
        200,
        cors
      );
    }
    if (request.method === "GET" && url.pathname === "/api/gamecast") {
      const eventId = String(url.searchParams.get("event") || "").trim();
      const mode = String(url.searchParams.get("mode") || "summary").trim().toLowerCase();
      if (!/^\d{6,12}$/.test(eventId)) {
        return jsonResp({ error: "Invalid numeric ESPN event ID" }, 400, cors);
      }
      if (mode !== "summary" && mode !== "situation") {
        return jsonResp({ error: "Invalid gamecast mode (use summary or situation)" }, 400, cors);
      }
      const upstreamUrl = `https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${encodeURIComponent(eventId)}`;
      const edgeCache = typeof caches !== "undefined" && caches?.default ? caches.default : null;
      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.search = `?event=${encodeURIComponent(eventId)}&mode=${encodeURIComponent(mode)}`;
      const cacheKeyReq = new Request(cacheKeyUrl.toString(), { method: "GET" });
      const summaryKeyUrl = new URL(request.url);
      summaryKeyUrl.search = `?event=${encodeURIComponent(eventId)}&mode=summary`;
      const summaryKeyReq = new Request(summaryKeyUrl.toString(), { method: "GET" });
      if (edgeCache) {
        try {
          const hit = await edgeCache.match(cacheKeyReq);
          if (hit) {
            const hitHeaders = new Headers(hit.headers);
            for (const [k, v] of Object.entries(cors)) hitHeaders.set(k, v);
            hitHeaders.set("X-Gamecast-Cache", "HIT");
            return new Response(hit.body, { status: hit.status, headers: hitHeaders });
          }
        } catch {
        }
      }
      try {
        let rawText = "";
        let summaryCacheReused = false;
        if (mode === "situation" && edgeCache) {
          try {
            const sumHit = await edgeCache.match(summaryKeyReq);
            if (sumHit && sumHit.ok) {
              rawText = await sumHit.text();
              summaryCacheReused = Boolean(rawText);
            }
          } catch {
          }
        }
        if (!rawText) {
          const upRes = await fetch(upstreamUrl, {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(5e3)
          });
          if (!upRes.ok) {
            return jsonResp(
              { error: `Upstream ESPN returned ${upRes.status}` },
              upRes.status >= 400 && upRes.status < 500 ? upRes.status : 502,
              cors
            );
          }
          rawText = await upRes.text();
        }
        let parsed = null;
        try {
          parsed = JSON.parse(rawText);
        } catch {
        }
        const comp = parsed?.header?.competitions?.[0] || {};
        const st = String(comp?.status?.type?.state || "").toLowerCase();
        const kickoffMs = Date.parse(comp?.date || "");
        const isImminentPreKickoff = st === "pre" && Number.isFinite(kickoffMs) && Date.now() >= kickoffMs - 15 * 6e4;
        const isNewlyPostSettling = st === "post" && Number.isFinite(kickoffMs) && Date.now() - kickoffMs <= 6 * 36e5;
        const summaryTtlSec = st === "post" ? isNewlyPostSettling ? 45 : 3600 : st === "pre" ? isImminentPreKickoff ? 3 : 30 : 3;
        if (mode === "situation" && !summaryCacheReused && edgeCache && rawText) {
          const sumPut = edgeCache.put(
            summaryKeyReq,
            new Response(rawText, {
              status: 200,
              headers: {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": `public, max-age=${summaryTtlSec}, s-maxage=${summaryTtlSec}`
              }
            })
          ).catch(() => {
          });
          if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(sumPut);
          else await sumPut;
        }
        let bodyOut = rawText;
        let ttlSec = summaryTtlSec;
        if (mode === "situation") {
          ttlSec = st === "post" ? 60 : 2;
          const sit = parsed?.situation || comp?.situation || {};
          const curDrv = parsed?.drives?.current;
          const prevDrvs = Array.isArray(parsed?.drives?.previous) ? parsed.drives.previous : [];
          const lastDrv = curDrv?.plays?.length ? curDrv : prevDrvs[prevDrvs.length - 1];
          const lastPl = lastDrv?.plays?.[lastDrv.plays.length - 1] || null;
          const totalPlays = prevDrvs.reduce((acc, d) => acc + (Array.isArray(d?.plays) ? d.plays.length : 0), 0) + (Array.isArray(curDrv?.plays) ? curDrv.plays.length : 0);
          const sitPlayId = String(sit?.lastPlay?.id || "");
          const lastPlId = String(lastPl?.id || "");
          const useLastPlEnd = Boolean(lastPl && (!sitPlayId || lastPlId && sitPlayId !== lastPlId));
          const compactSit = {
            state: st || "pre",
            clock: comp?.status?.displayClock || "",
            period: comp?.status?.period || 0,
            totalPlays,
            lastPlay: { id: lastPlId || sitPlayId },
            down: useLastPlEnd ? lastPl?.end?.down ?? sit?.down ?? -1 : sit?.down ?? lastPl?.end?.down ?? -1,
            distance: useLastPlEnd ? lastPl?.end?.distance ?? sit?.distance ?? -1 : sit?.distance ?? lastPl?.end?.distance ?? -1,
            yardLine: useLastPlEnd ? lastPl?.end?.yardLine ?? sit?.yardLine ?? -1 : sit?.yardLine ?? lastPl?.end?.yardLine ?? -1,
            possession: sit?.possession || lastPl?.end?.team?.id || "",
            homeTimeouts: sit?.homeTimeouts ?? -1,
            awayTimeouts: sit?.awayTimeouts ?? -1,
            isRedZone: Boolean(sit?.isRedZone),
            downDistanceText: String(
              useLastPlEnd ? lastPl?.end?.shortDownDistanceText || lastPl?.end?.downDistanceText || sit?.downDistanceText || "" : sit?.downDistanceText || sit?.shortDownDistanceText || lastPl?.end?.shortDownDistanceText || ""
            ).trim()
          };
          bodyOut = JSON.stringify(compactSit);
        }
        const outHeaders = new Headers({
          ...cors,
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${ttlSec}, s-maxage=${ttlSec}`,
          "X-Gamecast-Cache": "MISS",
          "X-Gamecast-TTL": String(ttlSec)
        });
        const responseToReturn = new Response(bodyOut, { status: 200, headers: outHeaders });
        if (edgeCache) {
          const toCache = responseToReturn.clone();
          const putPromise = edgeCache.put(cacheKeyReq, toCache).catch(() => {
          });
          if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(putPromise);
          else await putPromise;
        }
        return responseToReturn;
      } catch {
        return jsonResp({ error: "Upstream ESPN gamecast unreachable" }, 502, cors);
      }
    }
    if (request.method === "GET" && url.pathname === "/api/live-wire") {
      const liveMode = url.searchParams.get("live") === "1";
      const liveEventId = String(url.searchParams.get("event") || "").replace(/[^0-9]/g, "");
      const edgeTtlSec = liveMode ? 10 : 25;
      return handleCachedEdgeGet(request, team.abbr, edgeTtlSec, async () => {
        const teamOfficialXHandle = team.officialXHandle || OFFICIAL_TEAM_X_HANDLES[team.abbr] || "";
        const clubVideosUrl = team.clubRssUrls?.[1] || `https://www.${team.clubDomain}/rss/videos`;
        const clubVideosSitemapUrl = `https://www.${team.clubDomain}/sitemap-video-fast-changing.xml`;
        const xSyndicationHeaders = {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9"
        };
        const teamDataBasePath = `/data/teams/${team.slug}`;
        const readLocalTeamJson = /* @__PURE__ */ __name(async (fileName) => {
          if (!env2?.ASSETS) return null;
          try {
            const res = await env2.ASSETS.fetch(new Request(`${url.origin}${teamDataBasePath}/${fileName}`));
            return res.ok ? await res.json() : null;
          } catch {
            return null;
          }
        }, "readLocalTeamJson");
        const [teamReportersJson, teamRosterJson] = await Promise.all([
          readLocalTeamJson("reporters.json"),
          readLocalTeamJson("roster.json")
        ]);
        const teamExtraRssFeeds = resolveTeamBeatRssFeeds(team, teamReportersJson).slice(0, 6);
        const edgeFilmAndBeatXSpecs = selectEdgeLiveWireXSpecs(team, teamReportersJson, 4);
        let teamXStatus = 0;
        let nflXStatus = 0;
        const [
          rssXml,
          clubVideosXml,
          clubVideosSitemapXml,
          pfrXml,
          espnNews,
          liveSummaryJson,
          teamXTimelineHtml,
          nflXTimelineHtml,
          nflYtRssXml,
          extraFilmXHtmls,
          ...teamFeedXmls
        ] = await Promise.all([
          fetch(team.clubRssUrls[0], { signal: AbortSignal.timeout(4500) }).then((r) => r.ok ? r.text() : "").catch(() => ""),
          fetch(clubVideosUrl, { signal: AbortSignal.timeout(4e3) }).then((r) => r.ok ? r.text() : "").catch(() => ""),
          fetch(clubVideosSitemapUrl, { signal: AbortSignal.timeout(3500) }).then((r) => r.ok ? r.text() : "").catch(() => ""),
          fetch(`https://www.profootballrumors.com/${team.otcSlug}/feed`, { signal: AbortSignal.timeout(4500) }).then((r) => r.ok ? r.text() : "").catch(() => ""),
          // Server-side Worker MUST use `site.api.espn.com` (no CORS needed; `site.web.api.espn.com` WAF blocks Worker IPs)
          fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?team=${team.espnId}&limit=25`, {
            signal: AbortSignal.timeout(4500)
          }).then((r) => r.ok ? r.json() : null).catch(() => null),
          liveEventId ? fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${liveEventId}`, {
            signal: AbortSignal.timeout(4e3)
          }).then((r) => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null),
          teamOfficialXHandle ? fetch(`https://syndication.twitter.com/srv/timeline-profile/screen-name/${encodeURIComponent(teamOfficialXHandle)}`, {
            headers: xSyndicationHeaders,
            signal: AbortSignal.timeout(3500)
          }).then((r) => {
            teamXStatus = r.status;
            return r.ok ? r.text() : "";
          }).catch(() => "") : Promise.resolve(""),
          liveMode ? fetch("https://syndication.twitter.com/srv/timeline-profile/screen-name/NFL", {
            headers: xSyndicationHeaders,
            signal: AbortSignal.timeout(3500)
          }).then((r) => {
            nflXStatus = r.status;
            return r.ok ? r.text() : "";
          }).catch(() => "") : Promise.resolve(""),
          liveMode ? fetch("https://www.youtube.com/feeds/videos.xml?channel_id=UCDVYQ4Zhbm3S2dlz7P1GBDg", {
            signal: AbortSignal.timeout(3500)
          }).then((r) => r.ok ? r.text() : "").catch(() => "") : Promise.resolve(""),
          Promise.all(
            edgeFilmAndBeatXSpecs.map(
              (spec) => fetch(`https://syndication.twitter.com/srv/timeline-profile/screen-name/${encodeURIComponent(spec.handle)}`, {
                headers: xSyndicationHeaders,
                signal: AbortSignal.timeout(2800)
              }).then((r) => r.ok ? r.text() : "").catch(() => "")
            )
          ),
          ...teamExtraRssFeeds.map(
            (src) => fetch(src.url, {
              headers: { "User-Agent": "NflTeamsEdge/2.1" },
              signal: AbortSignal.timeout(3800)
            }).then((r) => r.ok ? r.text() : "").catch(() => "")
          )
        ]);
        const items = [];
        const seenUrls = /* @__PURE__ */ new Set();
        const nowEdgeMs = Date.now();
        const teamTerms = [team.nickname, ...team.keywordRules?.excludeGenericCity ? [] : [team.city], ...team.keywordRules?.requiredNicknames || [], ...team.aliases || []].filter(Boolean).map((s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
        const teamMentionRe = teamTerms.length ? new RegExp(`\\b(?:${teamTerms.join("|")})\\b`, "i") : null;
        const pickBestWorkerImg = /* @__PURE__ */ __name((imgs) => {
          const list = Array.isArray(imgs) ? imgs : [];
          let bestUrl = "";
          let bestScore = -Infinity;
          for (let i = 0; i < list.length; i += 1) {
            const im = list[i];
            let u = String(im?.url || "").trim();
            if (u.startsWith("http://")) u = `https://${u.slice(7)}`;
            if (!u.startsWith("https://")) continue;
            if (String(im?.type || "").toLowerCase() === "stitcher") continue;
            if (/stitcher\/sports|applewatch|\/teamlogos\/|\/i\/headshots\//i.test(u)) continue;
            const w = Number(im?.width || 0);
            const h = Number(im?.height || 0);
            const ratio = w > 0 && h > 0 ? w / h : 0;
            let sc = i === 0 ? 4 : 0;
            if (ratio >= 1.35 && ratio <= 2.1) sc += 28;
            else if (ratio >= 0.9 && ratio <= 1.1) sc -= 14;
            if (/\/photo\/\d{4}\/\d{4}\/r\d+/i.test(u) || /\b(?:getty|ap\b|associated press|usa today|imagn|reuters)\b/i.test(String(im?.credit || ""))) sc += 26;
            if (String(im?.type || "").toLowerCase() === "header") sc += 10;
            if (/(?:data[_-]?viz|power[_-]?rankings|playoff[_-]?tiers|mock[_-]?draft|graphic|collage)/i.test(u)) sc -= 26;
            if (sc > bestScore) {
              bestScore = sc;
              bestUrl = u;
            }
          }
          return bestUrl;
        }, "pickBestWorkerImg");
        const gameDayMatchers = buildActiveTeamGameDayMatchers(
          liveSummaryJson,
          team,
          Array.isArray(teamRosterJson?.players) ? teamRosterJson.players : []
        );
        const officialTeamXItems = parseOfficialXSyndicationTimelineHtml(teamXTimelineHtml, {
          handle: teamOfficialXHandle,
          team,
          isLeagueAccount: false,
          liveMode,
          teamMentionRe,
          gameDayMatchers,
          nowMs: nowEdgeMs,
          maxAgeHours: 72,
          maxItems: 14
        });
        const officialNflXItems = liveMode ? parseOfficialXSyndicationTimelineHtml(nflXTimelineHtml, {
          handle: "NFL",
          team,
          isLeagueAccount: true,
          liveMode,
          teamMentionRe,
          gameDayMatchers,
          nowMs: nowEdgeMs,
          maxAgeHours: 36,
          maxItems: 10
        }) : [];
        const extraFilmAndBeatXItems = [];
        edgeFilmAndBeatXSpecs.forEach((spec, idx) => {
          const html = Array.isArray(extraFilmXHtmls) ? extraFilmXHtmls[idx] : "";
          if (!html) return;
          const parsedList = parseOfficialXSyndicationTimelineHtml(html, {
            handle: spec.handle,
            team,
            isLeagueAccount: spec.isLeagueAccount,
            isBeatOrFilmAccount: spec.isBeatOrFilmAccount,
            allowLeagueWideFilmCharts: spec.allowLeagueWideFilmCharts,
            liveMode,
            teamMentionRe,
            gameDayMatchers,
            nowMs: nowEdgeMs,
            maxAgeHours: 96,
            maxItems: 8
          });
          extraFilmAndBeatXItems.push(...parsedList);
        });
        for (const xIt of [...officialTeamXItems, ...officialNflXItems, ...extraFilmAndBeatXItems]) {
          if (!xIt?.url || seenUrls.has(xIt.url)) continue;
          seenUrls.add(xIt.url);
          items.push(xIt);
        }
        if (nflYtRssXml && nflYtRssXml.includes("<entry>")) {
          for (const em of nflYtRssXml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)) {
            const eb = em[0];
            const vidId = (eb.match(/<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/i) || [])[1] || "";
            const title2 = decodeWorkerXml((eb.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
            const desc = decodeWorkerXml((eb.match(/<media:description[^>]*>([\s\S]*?)<\/media:description>/i) || [])[1] || "");
            const linkHref = (eb.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || (vidId ? `https://www.youtube.com/watch?v=${vidId}` : "");
            if (!vidId || !title2 || /\/shorts\//i.test(linkHref)) continue;
            const blob = `${title2} ${desc}`;
            const blobLower = blob.toLowerCase();
            let matchesActiveTeam = Boolean(teamMentionRe && teamMentionRe.test(blob));
            if (!matchesActiveTeam && gameDayMatchers) {
              for (const fn of gameDayMatchers.fullNames) {
                if (blobLower.includes(fn)) {
                  matchesActiveTeam = true;
                  break;
                }
              }
            }
            if (!matchesActiveTeam) continue;
            const ytUrl = `https://www.youtube.com/watch?v=${vidId}`;
            if (seenUrls.has(ytUrl)) continue;
            seenUrls.add(ytUrl);
            const pubRaw = (eb.match(/<published>([\s\S]*?)<\/published>/i) || [])[1] || "";
            const pubMs = pubRaw ? Date.parse(pubRaw) : nowEdgeMs;
            if (Number.isFinite(pubMs) && nowEdgeMs - pubMs > 72 * 36e5) continue;
            items.push({
              id: `yt_nfl_live_${vidId}`,
              type: "video",
              videoId: vidId,
              title: title2,
              summary: desc.slice(0, 220),
              url: ytUrl,
              externalVideoUrl: ytUrl,
              imageUrl: `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
              embeddable: false,
              isHighlightClip: true,
              isLiveGameHighlight: liveMode,
              outletId: "nfl_official",
              outletName: "NFL",
              reporterName: "NFL",
              author: "NFL",
              authorHandle: "@NFL",
              authorProfileUrl: "https://www.youtube.com/@NFL",
              trustTier: 1,
              publishedAt: Number.isFinite(pubMs) ? new Date(Math.min(nowEdgeMs, pubMs)).toISOString() : new Date(nowEdgeMs).toISOString()
            });
          }
        }
        if (Array.isArray(liveSummaryJson?.videos)) {
          for (const vid of liveSummaryJson.videos.slice(0, 12)) {
            const headline = decodeWorkerXml(vid?.headline || "");
            const mp4Raw = vid?.links?.source?.HD?.href || vid?.links?.source?.full?.href || vid?.links?.source?.href || "";
            const mp4Https = mp4Raw.startsWith("http://") ? `https://${mp4Raw.slice(7)}` : mp4Raw;
            const webRaw = vid?.links?.web?.href || mp4Https;
            const webHttps = webRaw.startsWith("http://") ? `https://${webRaw.slice(7)}` : webRaw;
            if (!headline || !mp4Https.startsWith("https://") || seenUrls.has(webHttps)) continue;
            seenUrls.add(webHttps);
            const durNum = Number(vid?.duration || 0);
            const durFmt = durNum > 0 ? `${Math.floor(durNum / 60)}:${String(Math.round(durNum % 60)).padStart(2, "0")}` : "";
            const thumbRaw = String(vid?.thumbnail || "");
            const thumbHttps = thumbRaw.startsWith("http://") ? `https://${thumbRaw.slice(7)}` : thumbRaw;
            items.push({
              id: `espn_hl_vid_${vid.id || items.length}`,
              type: "video",
              title: headline,
              summary: decodeWorkerXml(vid?.description || "").slice(0, 220),
              url: webHttps,
              videoStreamUrl: mp4Https,
              isHighlightClip: true,
              isLiveGameHighlight: true,
              duration: durFmt || void 0,
              embeddable: true,
              imageUrl: thumbHttps.startsWith("https://") ? thumbHttps : "",
              publishedAt: vid?.lastModified || vid?.originalPublishDate || new Date(nowEdgeMs).toISOString(),
              outletId: "espn",
              outletName: "ESPN",
              author: "ESPN",
              authorHandle: "@ESPNNFL",
              trustTier: 1
            });
          }
        }
        for (const a of espnNews?.articles || []) {
          if (!a?.headline || !a?.links?.web?.href || a.premium) continue;
          const teamCats = Array.isArray(a.categories) ? a.categories.filter((c) => c?.type === "team") : [];
          if (teamCats.length >= 6 && teamMentionRe && !teamMentionRe.test(`${a.headline} ${a.description || ""}`)) {
            continue;
          }
          if (seenUrls.has(a.links.web.href)) continue;
          seenUrls.add(a.links.web.href);
          items.push({
            id: `${team.abbr.toLowerCase()}_ew_${a.dataSourceIdentifier || a.id || ""}`,
            type: a.type === "Media" ? "video" : "article",
            title: decodeWorkerXml(a.headline),
            summary: decodeWorkerXml(a.description || ""),
            url: a.links.web.href,
            imageUrl: pickBestWorkerImg(a.images),
            publishedAt: a.published || (/* @__PURE__ */ new Date()).toISOString(),
            outletName: "ESPN",
            author: decodeWorkerXml(a.byline || "ESPN") || "ESPN"
          });
        }
        for (const m of (rssXml || "").matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
          if (items.length >= 45) break;
          const b = m[0];
          const title2 = decodeWorkerXml((b.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "");
          const link = decodeWorkerXml((b.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || "");
          if (!title2 || !link || !/^https:\/\//i.test(link) || seenUrls.has(link)) continue;
          const summary = decodeWorkerXml((b.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || "").slice(0, 220);
          if (isPromotionalAdvertisement({ type: "article", title: title2, summary, url: link })) continue;
          seenUrls.add(link);
          const pubRaw = decodeWorkerXml((b.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || "");
          const img = ((b.match(/<media:content[^>]*url="([^"]+)"/i) || b.match(/<enclosure[^>]*url="([^"]+)"/i) || [])[1] || "").replace(/&amp;/g, "&");
          const pubMs = pubRaw ? Date.parse(pubRaw) : nowEdgeMs;
          items.push({
            id: `${team.abbr.toLowerCase()}_clubrss_${items.length}`,
            type: "article",
            title: title2,
            summary,
            url: link,
            imageUrl: /^https:\/\//i.test(img) ? img : "",
            publishedAt: Number.isFinite(pubMs) ? new Date(Math.min(nowEdgeMs, pubMs)).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
            outletId: `${team.slug}_official`,
            outletName: `${team.clubDomain} Official`,
            author: `${team.clubDomain} Official`,
            trustTier: 1
          });
        }
        const clubVideoDurMap = /* @__PURE__ */ new Map();
        for (const sm of (clubVideosSitemapXml || "").matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
          const loc = (sm[1].match(/<loc>([^<]+)<\/loc>/i) || [])[1]?.trim();
          const sec = Number((sm[1].match(/<video:duration>(\d+)<\/video:duration>/i) || [])[1] || 0);
          const durStr = formatVideoDurationDisplay(sec);
          if (loc && durStr) clubVideoDurMap.set(loc.replace(/\/+$/, "").toLowerCase(), durStr);
        }
        for (const m of (clubVideosXml || "").matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
          if (items.length >= 58) break;
          const b = m[0];
          const title2 = decodeWorkerXml((b.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "");
          const link = decodeWorkerXml((b.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || "");
          if (!title2 || !link || !/^https:\/\//i.test(link) || seenUrls.has(link)) continue;
          const summary = decodeWorkerXml((b.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || "").slice(0, 220);
          if (isPromotionalAdvertisement({ type: "video", title: title2, summary, url: link })) continue;
          seenUrls.add(link);
          const pubRaw = decodeWorkerXml((b.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || "");
          const img = ((b.match(/<media:content[^>]*url="([^"]+)"/i) || b.match(/<media:thumbnail[^>]*url="([^"]+)"/i) || b.match(/<enclosure[^>]*url="([^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i) || [])[1] || "").replace(/&amp;/g, "&");
          const pubMs = pubRaw ? Date.parse(pubRaw) : nowEdgeMs;
          const clubVidDur = clubVideoDurMap.get(link.replace(/\/+$/, "").toLowerCase()) || void 0;
          items.push({
            id: `${team.abbr.toLowerCase()}_clubvid_${items.length}`,
            type: "video",
            title: title2,
            summary,
            url: link,
            externalVideoUrl: link,
            duration: clubVidDur,
            embeddable: false,
            isHighlightClip: true,
            isLiveGameHighlight: liveMode,
            imageUrl: /^https:\/\//i.test(img) ? img : "",
            publishedAt: Number.isFinite(pubMs) ? new Date(Math.min(nowEdgeMs, pubMs)).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
            outletId: `${team.slug}_official`,
            outletName: `${team.clubDomain} Official`,
            author: `${team.clubDomain} Video`,
            trustTier: 1
          });
        }
        for (const m of (pfrXml || "").matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
          if (items.length >= 68) break;
          const b = m[0];
          const title2 = decodeWorkerXml((b.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "");
          const link = decodeWorkerXml((b.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || "");
          if (!title2 || !link || !/^https:\/\//i.test(link) || seenUrls.has(link)) continue;
          const summary = decodeWorkerXml((b.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || "").slice(0, 220);
          if (isPromotionalAdvertisement({ type: "article", title: title2, summary, url: link })) continue;
          seenUrls.add(link);
          const pubRaw = decodeWorkerXml((b.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || "");
          const pubMs = pubRaw ? Date.parse(pubRaw) : nowEdgeMs;
          items.push({
            id: `${team.abbr.toLowerCase()}_pfrlive_${items.length}`,
            type: "article",
            title: title2,
            summary,
            url: link,
            imageUrl: "",
            publishedAt: Number.isFinite(pubMs) ? new Date(Math.min(nowEdgeMs, pubMs)).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
            outletId: "pfrumors",
            outletName: "Pro Football Rumors",
            author: "Pro Football Rumors",
            trustTier: 2
          });
        }
        const discoveredXStatusMap = /* @__PURE__ */ new Map();
        const xStatusRe = /https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{2,25})\/status\/(\d{15,22})/gi;
        const allowedTeamEmbeddedXHandles = new Set(WORKER_NATIONAL_HANDLE_SET);
        if (teamOfficialXHandle) allowedTeamEmbeddedXHandles.add(teamOfficialXHandle.toLowerCase());
        for (const spec of edgeFilmAndBeatXSpecs) {
          if (spec?.handle) allowedTeamEmbeddedXHandles.add(spec.handle.toLowerCase());
        }
        for (const r of Array.isArray(teamReportersJson?.reporters) ? teamReportersJson.reporters : []) {
          const rh = String(r?.handle || "").replace(/^@/, "").trim().toLowerCase();
          if (rh) allowedTeamEmbeddedXHandles.add(rh);
          for (const ha of Array.isArray(r?.handleAliases) ? r.handleAliases : []) {
            const ah = String(ha || "").replace(/^@/, "").trim().toLowerCase();
            if (ah) allowedTeamEmbeddedXHandles.add(ah);
          }
        }
        const scanXmlForX = /* @__PURE__ */ __name((rawXml) => {
          if (!rawXml) return;
          for (const xm of String(rawXml).replace(/\\\//g, "/").matchAll(xStatusRe)) {
            const h = xm[1];
            const sid = xm[2];
            if (!/^(i|intent|share|hashtag|search)$/i.test(h) && allowedTeamEmbeddedXHandles.has(h.toLowerCase()) && !discoveredXStatusMap.has(sid)) {
              discoveredXStatusMap.set(sid, h);
            }
          }
        }, "scanXmlForX");
        scanXmlForX(pfrXml);
        scanXmlForX(rssXml);
        teamExtraRssFeeds.forEach((src, sIdx) => {
          const xml = teamFeedXmls[sIdx] || "";
          if (!xml) return;
          scanXmlForX(xml);
          const blocks = xml.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi) || [];
          for (const block of blocks.slice(0, 12)) {
            const title2 = decodeWorkerXml((block.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
            const summary = decodeWorkerXml(
              (block.match(/<(?:description|summary|content)[^>]*>([\s\S]*?)<\/(?:description|summary|content)>/i) || [])[1] || ""
            ).slice(0, 240);
            const link = decodeWorkerXml(
              (block.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || (block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || ""
            );
            const pubRaw = decodeWorkerXml(
              (block.match(/<(?:pubDate|published|updated)>([\s\S]*?)<\/(?:pubDate|published|updated)>/i) || [])[1] || ""
            );
            const creator = decodeWorkerXml(
              (block.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i) || [])[1] || (block.match(/<author>[\s\S]*?<name>([^<]+)<\/name>/i) || [])[1] || ""
            );
            const img = ((block.match(/<media:content[^>]*url="([^"]+)"/i) || block.match(/<media:thumbnail[^>]*url="([^"]+)"/i) || block.match(/<enclosure[^>]*url="([^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i) || [])[1] || "").replace(/&amp;/g, "&");
            if (!title2 || !/^https:\/\//i.test(link) || seenUrls.has(link)) continue;
            if (isPromotionalAdvertisement({ type: "article", title: title2, summary, url: link })) continue;
            if ((src.filterByTeam || src.sfOnly) && teamMentionRe && !teamMentionRe.test(`${title2} ${summary}`)) continue;
            seenUrls.add(link);
            const pubMs = pubRaw ? Date.parse(pubRaw) : nowEdgeMs;
            items.push({
              id: `team_edge_${team.slug}_${src.outletId}_${items.length}`,
              type: "article",
              title: title2,
              summary,
              url: link,
              imageUrl: /^https:\/\//i.test(img) && !/pixel|tracker|1x1|fb-og-image/i.test(img) ? img : "",
              publishedAt: Number.isFinite(pubMs) ? new Date(Math.min(nowEdgeMs, pubMs)).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
              outletId: src.outletId,
              outletName: src.outletName,
              author: creator || src.outletName,
              trustTier: src.trustTier
            });
          }
        });
        if (discoveredXStatusMap.size > 0) {
          const sortedAllX = [...discoveredXStatusMap.entries()].sort((a, b) => BigInt(b[0]) > BigInt(a[0]) ? 1 : -1);
          const handleCounts = /* @__PURE__ */ new Map();
          const diverseXBatch = [];
          for (const entry of sortedAllX) {
            if (diverseXBatch.length >= 16) break;
            const hk = entry[1].toLowerCase();
            if ((handleCounts.get(hk) || 0) >= 3) continue;
            handleCounts.set(hk, (handleCounts.get(hk) || 0) + 1);
            diverseXBatch.push(entry);
          }
          await Promise.all(
            diverseXBatch.map(async ([sid, fallbackHandle]) => {
              try {
                const sr = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${sid}&token=x`, {
                  signal: AbortSignal.timeout(3e3)
                });
                if (!sr.ok) return;
                const syn = await sr.json();
                const txt = typeof syn?.text === "string" ? normalizeMultilineSocialText(decodeHtmlEntities(syn.text)) : "";
                const synMedia = extractXSyndicationMedia(syn);
                if (!txt || txt.length < (synMedia.mp4Url || synMedia.imageUrl ? 6 : 16)) return;
                const synExpandedUrls = Array.isArray(syn?.entities?.urls) ? syn.entities.urls.map((u) => u?.expanded_url || "").filter(Boolean) : [];
                if (isPromotionalAdvertisement({ type: "tweet", title: txt, fullText: txt, expandedUrls: synExpandedUrls })) {
                  return;
                }
                const handle = syn.user?.screen_name || fallbackHandle;
                const bestMp4 = synMedia.mp4Url;
                const durMs = synMedia.durationMs;
                const durFmt = !synMedia.isAnimatedGif && durMs >= 4e3 ? `${Math.floor(durMs / 6e4)}:${String(Math.round(durMs % 6e4 / 1e3)).padStart(2, "0")}` : "";
                const thumb = synMedia.imageUrl || "";
                const snowMs = Number((BigInt(sid) >> 22n) + 1288834974657n);
                const postUrl = `https://x.com/${handle}/status/${sid}`;
                if (seenUrls.has(postUrl)) return;
                seenUrls.add(postUrl);
                const synInlineLinks = extractXEntityInlineLinks(syn?.entities, syn?.card);
                items.push({
                  id: `x_edge_${sid}`,
                  type: "tweet",
                  title: txt.slice(0, 320),
                  fullText: txt,
                  url: postUrl,
                  ...synInlineLinks.length > 0 ? { inlineLinks: synInlineLinks } : {},
                  imageUrl: thumb.startsWith("https://") ? thumb : "",
                  ...Array.isArray(synMedia.imageUrls) && synMedia.imageUrls.length > (bestMp4 ? 0 : 1) ? { imageUrls: synMedia.imageUrls } : {},
                  videoStreamUrl: bestMp4 || void 0,
                  isAnimatedGif: synMedia.isAnimatedGif || void 0,
                  isHighlightClip: Boolean(bestMp4 && (synMedia.isAnimatedGif || durMs >= 4e3 || durMs === 0)),
                  isLiveGameHighlight: Boolean(liveMode && bestMp4 && (synMedia.isAnimatedGif || durMs >= 4e3 || durMs === 0)),
                  hasInlineChartImage: Boolean(synMedia.isPhoto || synMedia.imageUrls && synMedia.imageUrls.length > 1) || void 0,
                  duration: durFmt || void 0,
                  embeddable: true,
                  outletId: "x_beat",
                  outletName: "X Beat",
                  author: syn.user?.name ? decodeHtmlEntities(syn.user.name) : `@${handle}`,
                  authorHandle: `@${handle}`,
                  authorProfileUrl: `https://x.com/${handle}`,
                  publishedAt: new Date(Math.min(nowEdgeMs, snowMs)).toISOString()
                });
              } catch {
              }
            })
          );
        }
        const durEnrichJobs = [];
        let espnDurBudget = 6;
        let ytDurBudget = 4;
        for (const it of items) {
          if (!it || it.duration || it.isAnimatedGif) continue;
          if (it.type !== "video" && !it.videoId && !it.videoStreamUrl && !it.externalVideoUrl) continue;
          const espnMatch = String(it.url || "").match(/espn\.com\/video\/clip\/_\/id\/(\d+)/i);
          if (espnMatch?.[1] && espnDurBudget > 0) {
            espnDurBudget -= 1;
            durEnrichJobs.push(
              fetch(`https://api-app.espn.com/v1/video/clips/${encodeURIComponent(espnMatch[1])}`, {
                signal: AbortSignal.timeout(2500)
              }).then((r) => r.ok ? r.json() : null).then((j) => {
                const d = formatVideoDurationDisplay(Number(j?.videos?.[0]?.duration || 0));
                if (d) it.duration = d;
              }).catch(() => {
              })
            );
          } else if (it.videoId && ytDurBudget > 0) {
            ytDurBudget -= 1;
            durEnrichJobs.push(
              fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(it.videoId)}`, {
                headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36" },
                signal: AbortSignal.timeout(2600)
              }).then((r) => r.ok ? r.text() : "").then((html) => {
                const lm = html.match(/"lengthSeconds"\s*:\s*"(\d+)"/);
                const iso = html.match(/itemprop="duration"\s+content="(PT[^"]+)"/i);
                const d = formatVideoDurationDisplay(lm?.[1] ? Number(lm[1]) : iso?.[1] || "");
                if (d) it.duration = d;
              }).catch(() => {
              })
            );
          }
        }
        if (durEnrichJobs.length > 0) {
          await Promise.all(durEnrichJobs);
        }
        const normEdgeVidTitle = /* @__PURE__ */ __name((t) => String(t || "").toLowerCase().replace(/[’‘`]/g, "'").replace(/\s*\|\s*[^|]+$/, "").replace(/[^a-z0-9]+/g, " ").trim().slice(0, 52), "normEdgeVidTitle");
        const edgeDurByTitle = /* @__PURE__ */ new Map();
        for (const it of items) {
          if (!it?.duration) continue;
          const k = normEdgeVidTitle(it.title);
          if (k.length >= 14 && !edgeDurByTitle.has(k)) edgeDurByTitle.set(k, it.duration);
        }
        for (const it of items) {
          if (!it || it.duration || it.isAnimatedGif) continue;
          if (it.type !== "video" && !it.videoId && !it.videoStreamUrl && !it.externalVideoUrl) continue;
          const k = normEdgeVidTitle(it.title);
          if (k.length >= 14 && edgeDurByTitle.has(k)) it.duration = edgeDurByTitle.get(k);
        }
        return jsonResp(
          {
            ok: true,
            teamAbbr: team.abbr,
            liveMode,
            cacheTtlSec: edgeTtlSec,
            fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
            clubRssAvailable: Boolean(rssXml && rssXml.includes("<item")),
            sourceDiag: {
              teamXStatus,
              nflXStatus,
              espnSummaryVideos: Array.isArray(liveSummaryJson?.videos) ? liveSummaryJson.videos.length : 0
            },
            items
          },
          200,
          cors
        );
      }, cors);
    }
    if (request.method === "POST" && url.pathname === "/api/expand-urls") {
      const body = await request.json().catch(() => null);
      const rawUrls = Array.isArray(body?.urls) ? body.urls.slice(0, 12) : [];
      const expanded = {};
      const cache = typeof caches !== "undefined" ? caches.default : null;
      await Promise.all(
        rawUrls.map(async (u) => {
          const clean = String(u || "").trim();
          let parsed = null;
          try {
            parsed = new URL(clean);
          } catch {
            return;
          }
          if (parsed.protocol !== "https:" || !ALLOWED_SHORTENER_HOST_RE.test(parsed.hostname)) return;
          const cacheKey = cache ? new Request(`https://cache.internal/expand-url?u=${encodeURIComponent(clean)}`, { method: "GET" }) : null;
          if (cache && cacheKey) {
            try {
              const hit = await cache.match(cacheKey);
              if (hit) {
                const cachedUrl = await hit.text();
                if (cachedUrl && /^https:\/\//i.test(cachedUrl)) {
                  expanded[clean] = cachedUrl;
                  return;
                }
              }
            } catch {
            }
          }
          for (const method of ["HEAD", "GET"]) {
            try {
              const res = await fetch(clean, {
                method,
                redirect: "follow",
                headers: { "User-Agent": "Mozilla/5.0 (compatible; NFLFaithfulBot/1.0)" },
                signal: AbortSignal.timeout(4e3)
              });
              if (res?.url) {
                const dest = new URL(res.url.startsWith("http://") ? `https://${res.url.slice(7)}` : res.url);
                if (dest.protocol === "https:" && !ALLOWED_SHORTENER_HOST_RE.test(dest.hostname.toLowerCase())) {
                  const resolved = stripEdgeTrackingParams(dest.toString());
                  expanded[clean] = resolved;
                  if (cache && cacheKey) {
                    await cache.put(
                      cacheKey,
                      new Response(resolved, {
                        status: 200,
                        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" }
                      })
                    ).catch(() => {
                    });
                  }
                  break;
                }
              }
            } catch {
            }
          }
        })
      );
      return jsonResp({ ok: true, expanded }, 200, cors);
    }
    if (request.method === "GET" && url.pathname === "/api/gameday-inactives") {
      return handleCachedEdgeGet(request, team.abbr, 90, async () => {
        const teamsParam = String(url.searchParams.get("teams") || team.abbr).split(",").map((s) => normalizeAnyTeamAbbr(s.trim())).filter(Boolean);
        const primaryAbbr = teamsParam[0] || team.abbr;
        const oppAbbr = teamsParam[1] && teamsParam[1] !== primaryAbbr ? teamsParam[1] : "";
        const targetTeams = [primaryAbbr, oppAbbr].filter(Boolean);
        const primaryTeam = getTeamByAbbr(primaryAbbr) || team;
        const oppTeam = oppAbbr ? getTeamByAbbr(oppAbbr) : null;
        const week = Number(url.searchParams.get("week") || 0) || null;
        const oppName = String(url.searchParams.get("oppName") || oppTeam?.fullName || "").slice(0, 48);
        const gameId = String(url.searchParams.get("gameId") || "").trim();
        const kickoffMsParam = Number(url.searchParams.get("kickoffMs") || 0) || 0;
        const [injJson, rotoHtml, ...clubRssXmls] = await Promise.all([
          fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/injuries?team=${primaryTeam.espnId}`, {
            signal: AbortSignal.timeout(5500)
          }).then((r) => r.ok ? r.json() : null).catch(() => null),
          fetch("https://www.rotowire.com/football/inactives.php", {
            signal: AbortSignal.timeout(5500),
            headers: { "User-Agent": "Mozilla/5.0 (compatible; NFLFaithfulBot/1.0)" }
          }).then((r) => r.ok ? r.text() : "").catch(() => ""),
          ...targetTeams.map((abbr) => {
            const rssUrl = NFL_TEAM_OFFICIAL_RSS_URLS[abbr];
            if (!rssUrl) return Promise.resolve("");
            return fetch(rssUrl, {
              headers: { "User-Agent": "NFLFaithfulEdge/1.0" },
              signal: AbortSignal.timeout(5e3)
            }).then((r) => r.ok ? r.text() : "").catch(() => "");
          })
        ]);
        const rwByTeam = parseRotoWireInactivesHtml(rotoHtml, targetTeams);
        const discoveredByTeam = {};
        const sourceUrlByTeam = {};
        targetTeams.forEach((abbr, idx) => {
          const discovered = discoverOfficialClubInactivesRssItem(clubRssXmls[idx] || "", {
            kickoffMs: kickoffMsParam,
            week
          });
          if (discovered?.url) {
            discoveredByTeam[abbr] = discovered;
            sourceUrlByTeam[abbr] = discovered.url;
          }
        });
        const clubParsedByTeam = {};
        await Promise.all(
          targetTeams.map(async (abbr) => {
            const disc = discoveredByTeam[abbr];
            if (!disc?.url) return;
            let artHtml = "";
            try {
              const artRes = await fetch(disc.url, {
                headers: { "User-Agent": "Mozilla/5.0 (compatible; NFLFaithfulEdge/1.0)" },
                signal: AbortSignal.timeout(5e3)
              });
              if (artRes.ok) artHtml = await artRes.text();
            } catch {
            }
            const parseSource = artHtml || disc.inlineHtml || disc.description || "";
            if (!parseSource) return;
            const tCfg = abbr === primaryAbbr ? primaryTeam : oppTeam;
            const parsed = parseOfficialClubInactivesArticle(parseSource, [], {
              week,
              teamAbbr: abbr,
              teamName: tCfg?.fullName || (abbr === oppAbbr ? oppName : "")
            });
            if (parsed.officialPosted) {
              clubParsedByTeam[abbr] = parsed;
            }
          })
        );
        const buildTeamInactivesPayload = /* @__PURE__ */ __name((abbr) => {
          const tCfg = abbr === primaryAbbr ? primaryTeam : oppTeam;
          const clubLabel = `${tCfg?.clubDomain || abbr} Official`;
          let list = [];
          let activeNames = [];
          let emergencyQbNames = [];
          let sourceRank = 0;
          let sourceLabel = "RotoWire NFL Inactives";
          if (clubParsedByTeam[abbr]?.inactives?.length >= 3) {
            list = clubParsedByTeam[abbr].inactives;
            activeNames = Array.isArray(clubParsedByTeam[abbr].activeNames) ? [...clubParsedByTeam[abbr].activeNames] : [];
            emergencyQbNames = list.filter(
              (p) => clubParsedByTeam[abbr].emergencyQbKeys?.has(
                String(p.name || "").toLowerCase().replace(/[^a-z0-9]/g, "")
              )
            ).map((p) => p.name);
            sourceRank = 4;
            sourceLabel = clubLabel;
          } else if ((rwByTeam[abbr] || []).length >= 3) {
            list = rwByTeam[abbr];
            sourceRank = 3;
            sourceLabel = "RotoWire NFL Inactives";
          }
          return {
            teamAbbr: abbr,
            teamName: tCfg?.fullName || "",
            officialPosted: list.length >= 3,
            sourceRank,
            inactives: list,
            activeNames,
            emergencyQbNames,
            sourceUrl: sourceUrlByTeam[abbr] || "https://www.rotowire.com/football/inactives.php",
            sourceLabel
          };
        }, "buildTeamInactivesPayload");
        const primaryOut = buildTeamInactivesPayload(primaryAbbr);
        const oppOut = oppAbbr ? buildTeamInactivesPayload(oppAbbr) : null;
        if (/^\d{6,12}$/.test(gameId)) {
          await Promise.all(
            targetTeams.map(async (abbr) => {
              const tid = ESPN_NFL_TEAM_IDS[abbr];
              if (!tid) return;
              try {
                const eUrl = `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${encodeURIComponent(gameId)}/competitions/${encodeURIComponent(gameId)}/competitors/${tid}/roster`;
                const eRes = await fetch(eUrl, {
                  headers: { "User-Agent": "NFLFaithfulEdge/1.0" },
                  signal: AbortSignal.timeout(2200)
                });
                if (!eRes.ok) return;
                const eJson = await eRes.json();
                const parsed = parseEspnCoreEventRosterInactives(eJson, []);
                if (!parsed.officialPosted) return;
                const slot = abbr === primaryAbbr ? primaryOut : oppOut;
                if (!slot) return;
                if (parsed.activeNames?.length >= 44) {
                  slot.activeNames = Array.from(/* @__PURE__ */ new Set([...slot.activeNames || [], ...parsed.activeNames]));
                }
                if (slot.inactives.length < 3 && !parsed.usedDidNotPlayMode) {
                  slot.inactives = parsed.inactives;
                  slot.officialPosted = parsed.inactives.length >= 3;
                  slot.sourceRank = 3;
                  slot.sourceLabel = "ESPN Official Game Roster";
                }
              } catch {
              }
            })
          );
        }
        const allRequestedPosted = Boolean(primaryOut?.officialPosted && (!oppOut || oppOut.officialPosted));
        return jsonResp(
          {
            ok: true,
            teamAbbr: primaryTeam.abbr,
            oppAbbr: oppTeam?.abbr || "",
            fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
            sf: primaryOut,
            opp: oppOut,
            injuries: injJson?.injuries || []
          },
          200,
          cors,
          { "X-Edge-TTL": allRequestedPosted ? "90" : "15" }
        );
      }, cors);
    }
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/api/video-stream") {
      const target = String(url.searchParams.get("url") || "").trim();
      if (!isAllowedInlineVideoStreamUrl(target)) {
        return jsonResp({ error: "Video host not allowlisted" }, 403, cors);
      }
      try {
        const upstream = await fetch(target, {
          method: request.method,
          headers: request.headers.get("Range") ? { Range: request.headers.get("Range") } : {},
          redirect: "follow",
          signal: AbortSignal.timeout(12e3)
        });
        if (upstream.url && !isAllowedInlineVideoStreamUrl(upstream.url)) {
          return jsonResp({ error: "Redirected video host not allowlisted" }, 403, cors);
        }
        const headers = new Headers(cors);
        headers.set("Content-Type", upstream.headers.get("Content-Type") || "video/mp4");
        headers.set("Accept-Ranges", upstream.headers.get("Accept-Ranges") || "bytes");
        headers.set("Cross-Origin-Resource-Policy", "cross-origin");
        headers.set("Cache-Control", "public, max-age=86400");
        for (const h of ["Content-Length", "Content-Range", "ETag", "Last-Modified"]) {
          const val = upstream.headers.get(h);
          if (val) headers.set(h, val);
        }
        return new Response(request.method === "HEAD" ? null : upstream.body, {
          status: upstream.status,
          headers
        });
      } catch {
        return jsonResp({ error: "Video stream upstream unreachable" }, 502, cors);
      }
    }
    if (url.pathname === "/api/daily-news-brief") {
      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(trackActiveTeamVisit(env2, team));
      }
      const noStoreHeaders = { "Cache-Control": "no-store" };
      const latestKvKey = `daily_news_brief_latest_v7:${team.abbr}`;
      const briefTtlSec = 60 * 60 * 72;
      if (request.method === "GET") {
        const cycleKey = String(url.searchParams.get("cycleKey") || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)).replace(
          /[^A-Za-z0-9@_-]/g,
          ""
        );
        const allowLatest = url.searchParams.get("allowLatest") === "1";
        const kvKey = `daily_news_brief_v7:${team.abbr}:${cycleKey}`;
        const existing = await env2.SHARED_CACHE?.get(kvKey, "json");
        if (existing && !hasCrossTeam49ersLeak(existing.rawText || JSON.stringify(existing.data || ""), team)) {
          return jsonResp({ cached: true, teamAbbr: team.abbr, ...existing }, 200, cors, noStoreHeaders);
        }
        if (allowLatest) {
          const latest = await env2.SHARED_CACHE?.get(latestKvKey, "json");
          const requestedPostGame = /@postgame-/i.test(cycleKey);
          const latestIsSameOrNewerPostGame = !requestedPostGame || /@postgame-/i.test(String(latest?.cycleKey || "")) && String(latest?.cycleKey || "").slice(0, 10) >= cycleKey.slice(0, 10);
          if (latest && latestIsSameOrNewerPostGame && !hasCrossTeam49ersLeak(latest.rawText || JSON.stringify(latest.data || ""), team)) {
            return jsonResp(
              { cached: true, latestFallback: true, teamAbbr: team.abbr, ...latest },
              200,
              cors,
              noStoreHeaders
            );
          }
        }
        return jsonResp({ cached: false, teamAbbr: team.abbr, cycleKey, rawText: "" }, 200, cors, noStoreHeaders);
      }
      if (request.method === "POST") {
        const rawBodyText = await request.text().catch(() => "");
        if (rawBodyText.length > 64e3) {
          return jsonResp({ error: "Daily news brief payload too large" }, 413, cors, noStoreHeaders);
        }
        let body = null;
        try {
          body = rawBodyText ? JSON.parse(rawBodyText) : null;
        } catch {
        }
        if (!body || !body.prompt && !body.seedData && !body.seedRawText) {
          return jsonResp({ error: "Invalid daily news brief payload" }, 400, cors, noStoreHeaders);
        }
        const cycleKey = String(body.cycleKey || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)).replace(/[^A-Za-z0-9@_-]/g, "");
        const kvKey = `daily_news_brief_v7:${team.abbr}:${cycleKey}`;
        const existing = await env2.SHARED_CACHE?.get(kvKey, "json");
        if (existing && !body.forceRefresh && !hasCrossTeam49ersLeak(existing.rawText || JSON.stringify(existing.data || ""), team)) {
          return jsonResp({ cached: true, teamAbbr: team.abbr, ...existing }, 200, cors, noStoreHeaders);
        }
        if ((body.seedData || body.seedRawText) && !body.prompt) {
          const validSeedData = body.seedData && typeof body.seedData === "object" && !Array.isArray(body.seedData) && typeof body.seedData.headline === "string" && body.seedData.headline.trim().length > 0 && Array.isArray(body.seedData.bullets) && body.seedData.bullets.length >= 2 ? body.seedData : null;
          const cleanSeedRawText = typeof body.seedRawText === "string" ? body.seedRawText.trim().slice(0, 16e3) : "";
          if (!validSeedData && !cleanSeedRawText) {
            return jsonResp({ error: "Invalid daily news brief seed payload" }, 400, cors, noStoreHeaders);
          }
          const seedCheckText = `${cleanSeedRawText} ${JSON.stringify(validSeedData || "")}`;
          if (hasCrossTeam49ersLeak(seedCheckText, team)) {
            return jsonResp({ error: "Rejected cross-team contamination in daily brief seed" }, 422, cors, noStoreHeaders);
          }
          const seeded = {
            teamAbbr: team.abbr,
            cycleKey,
            modelUsed: String(body.modelUsed || PRIMARY_GEMINI_REASONING_MODEL).slice(0, 64),
            generatedAt: String(body.generatedAt || (/* @__PURE__ */ new Date()).toISOString()).slice(0, 40),
            rawText: cleanSeedRawText,
            data: validSeedData
          };
          const serializedSeed = JSON.stringify(seeded);
          if (serializedSeed.length > 32e3) {
            return jsonResp({ error: "Daily news brief seed exceeds size cap" }, 413, cors, noStoreHeaders);
          }
          const existingLatestSeed = await env2.SHARED_CACHE?.get(latestKvKey, "json").catch(() => null);
          const shouldPromoteSeedLatest = shouldAdvanceLatestBriefPointer(existingLatestSeed, seeded);
          await Promise.all([
            env2.SHARED_CACHE?.put(kvKey, serializedSeed, { expirationTtl: briefTtlSec }),
            ...shouldPromoteSeedLatest ? [env2.SHARED_CACHE?.put(latestKvKey, serializedSeed, { expirationTtl: briefTtlSec })] : []
          ]);
          return jsonResp({ cached: false, seeded: true, ...seeded }, 200, cors, noStoreHeaders);
        }
        const forwarded = await maybeForwardHubAiPost(request, url, env2, rawBodyText, cors);
        if (forwarded) return forwarded;
        const lockKey = `lock:brief:${team.abbr}:${cycleKey}`;
        const existingLock = await env2.SHARED_CACHE?.get(lockKey);
        if (existingLock) {
          return jsonResp({ cached: false, inFlight: true, teamAbbr: team.abbr, cycleKey }, 202, cors, noStoreHeaders);
        }
        await env2.SHARED_CACHE?.put(lockKey, "1", { expirationTtl: 120 });
        try {
          const quota = await checkAndReserveDailyQuota(env2, team);
          if (!quota.allowed) {
            return jsonResp({ error: "Daily league quota reserved for priority teams", ...quota }, 429, cors, noStoreHeaders);
          }
          const editorialSystem = buildTeamEditorialSystemPrompt(team);
          const clientSystem = String(body.systemPrompt || "").slice(0, 8e3);
          const effectiveSystem = clientSystem ? `${editorialSystem}

${clientSystem}` : editorialSystem;
          const gen = await callGeminiSinglePass(env2, {
            systemPrompt: effectiveSystem,
            userPrompt: String(body.prompt).slice(0, 24e3),
            thinkingLevel: "XHIGH",
            useGoogleSearch: true,
            pool: "premier",
            team
          });
          if (!gen.ok) return jsonResp({ error: gen.error }, gen.status || 502, cors, noStoreHeaders);
          const payloadOut = {
            teamAbbr: team.abbr,
            cycleKey,
            modelUsed: gen.modelUsed,
            thinkingLevel: gen.thinkingLevelUsed,
            grounded: Boolean(gen.grounded),
            generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
            rawText: gen.rawText
          };
          if (isCacheableStructuredIntel(gen.rawText, team)) {
            const serializedOut = JSON.stringify(payloadOut);
            const existingLatestGen = await env2.SHARED_CACHE?.get(latestKvKey, "json").catch(() => null);
            const shouldPromoteGenLatest = shouldAdvanceLatestBriefPointer(existingLatestGen, payloadOut);
            await Promise.all([
              env2.SHARED_CACHE?.put(kvKey, serializedOut, { expirationTtl: briefTtlSec }),
              ...shouldPromoteGenLatest ? [env2.SHARED_CACHE?.put(latestKvKey, serializedOut, { expirationTtl: briefTtlSec })] : []
            ]);
          }
          return jsonResp({ cached: false, ...payloadOut }, 200, cors, noStoreHeaders);
        } finally {
          await env2.SHARED_CACHE?.delete(lockKey).catch(() => {
          });
        }
      }
    }
    if (request.method === "POST" && url.pathname === "/api/matchup-intel") {
      const rawBodyText = await request.text().catch(() => "");
      let body = null;
      try {
        body = rawBodyText ? JSON.parse(rawBodyText) : null;
      } catch {
      }
      if (!body?.prompt) return jsonResp({ error: "Invalid matchup intel payload" }, 400, cors);
      const seasonYear = Number(body.seasonYear || 2026);
      const week = Number(body.week || 1);
      const oppAbbr = String(body.oppAbbr || "OPP").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      const datePt = String(body.datePt || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)).replace(/[^0-9-]/g, "");
      const slot = resolveMatchupIntelSlot(team, datePt, Date.now());
      const cacheTtlSec = team.abbr === "SF" ? 60 * 60 * 26 : 60 * 60 * 84;
      const kvKey = `matchup_intel_v6:${team.abbr}:${seasonYear}:wk${week}:${oppAbbr}:${slot}`;
      const existing = await env2.SHARED_CACHE?.get(kvKey, "json");
      if (existing && !body.forceRefresh && !hasCrossTeam49ersLeak(existing.rawText || JSON.stringify(existing.data || ""), team, oppAbbr) && !hasCrossOpponentCoachLeak(existing.rawText || JSON.stringify(existing.data || ""), team, oppAbbr)) {
        return jsonResp({ cached: true, teamAbbr: team.abbr, ...existing }, 200, cors);
      }
      const forwarded = await maybeForwardHubAiPost(request, url, env2, rawBodyText, cors);
      if (forwarded) return forwarded;
      const lockKey = `lock:matchup:${team.abbr}:${seasonYear}:wk${week}:${oppAbbr}:${slot}`;
      const existingLock = await env2.SHARED_CACHE?.get(lockKey);
      if (existingLock) {
        return jsonResp({ cached: false, inFlight: true, teamAbbr: team.abbr, slot }, 202, cors);
      }
      await env2.SHARED_CACHE?.put(lockKey, "1", { expirationTtl: 120 });
      try {
        const quota = await checkAndReserveDailyQuota(env2, team);
        if (!quota.allowed) return jsonResp({ error: "Daily league quota reserved", ...quota }, 429, cors);
        const editorialSystem = buildTeamEditorialSystemPrompt(team);
        const clientSystem = String(body.systemPrompt || "").slice(0, 8e3);
        const effectiveSystem = clientSystem ? `${editorialSystem}

${clientSystem}` : editorialSystem;
        const gen = await callGeminiSinglePass(env2, {
          systemPrompt: effectiveSystem,
          userPrompt: String(body.prompt).slice(0, 24e3),
          thinkingLevel: "XHIGH",
          useGoogleSearch: true,
          pool: "premier",
          team
        });
        if (!gen.ok) return jsonResp({ error: gen.error }, gen.status || 502, cors);
        const out = {
          teamAbbr: team.abbr,
          datePt,
          seasonYear,
          week,
          oppAbbr,
          slot,
          modelUsed: gen.modelUsed,
          thinkingLevel: gen.thinkingLevelUsed,
          grounded: Boolean(gen.grounded),
          generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
          rawText: gen.rawText
        };
        if (isCacheableStructuredIntel(gen.rawText, team, oppAbbr)) {
          await env2.SHARED_CACHE?.put(kvKey, JSON.stringify(out), { expirationTtl: cacheTtlSec });
        }
        return jsonResp({ cached: false, ...out }, 200, cors);
      } finally {
        await env2.SHARED_CACHE?.delete(lockKey).catch(() => {
        });
      }
    }
    if (request.method === "POST" && (url.pathname === "/api/analyze" || url.pathname === "/api/podcast")) {
      const supplied = String(request.headers.get("X-Group-Passcode") || "").trim();
      const expected = String(env2.GROUP_PASSCODE || "").trim();
      if (!expected || !supplied || supplied !== expected) {
        return jsonResp(
          {
            error: "Interactive Auto Pods and Deep Analysis use your own free Google AI Studio API key (enter it in Settings or the Auto Pod panel)."
          },
          401,
          cors
        );
      }
      return jsonResp({ error: "Use direct browser BYOK mode for interactive generation." }, 400, cors);
    }
    if (url.pathname.startsWith("/api/")) {
      return jsonResp({ error: "Not Found" }, 404, cors);
    }
    if (env2.ASSETS) {
      const isHtmlShellPath = url.pathname === "/" || url.pathname === "/index.html";
      if (hubHost && isHtmlShellPath && !explicitQueryTeam) {
        const portalRes = await fetchStaticAssetNoRedirect(env2, "/nfl-portal", request, "/nfl-portal.html");
        if (portalRes && portalRes.ok) {
          const headers = new Headers(portalRes.headers);
          headers.set("Content-Type", "text/html; charset=utf-8");
          headers.set("Cache-Control", "public, max-age=0, must-revalidate");
          headers.set("X-Content-Type-Options", "nosniff");
          headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
          return new Response(request.method === "HEAD" ? null : portalRes.body, {
            status: 200,
            headers
          });
        }
      }
      const assetRes = isHtmlShellPath ? await fetchStaticAssetNoRedirect(env2, `/${url.search}`, request, "/index.html") : await env2.ASSETS.fetch(request);
      if (assetRes && assetRes.ok && isHtmlShellPath && (assetRes.headers.get("Content-Type") || "").includes("text/html")) {
        if (ctx && typeof ctx.waitUntil === "function") {
          ctx.waitUntil(trackActiveTeamVisit(env2, team));
        }
        return rewriteHtmlForTeam(assetRes, team, { isHubMode: hubHost, requestUrl: url });
      }
      if (assetRes) return assetRes;
    }
    return jsonResp({ error: "Not Found" }, 404, cors);
  }
};
export {
  OFFICIAL_TEAM_X_HANDLES,
  buildActiveTeamGameDayMatchers,
  worker_default as default,
  parseOfficialXSyndicationTimelineHtml,
  resolveMatchupIntelSlot,
  selectEdgeLiveWireXSpecs,
  shouldAdvanceLatestBriefPointer
};
//# sourceMappingURL=bundledWorker-0.04152935777672073.mjs.map
