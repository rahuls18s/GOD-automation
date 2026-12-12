# class: FullConfig

Resolved configuration which is accessible via [`property: TestInfo.config`] and is passed to the test reporters. To see the format of Playwright configuration file, please see [TestConfig] instead.

## property: FullConfig.argv
- type: <[Array]<[string]>>

Snapshot of [`process.argv`](https://nodejs.org/api/process.html#processargv)
captured in the runner process. Useful for reading custom command-line
arguments — for example, args supplied after the `--` separator
(`npx playwright test -- --build-path=./out`). Playwright does not parse
these; consumers are responsible for slicing and interpreting them with
any argument-parsing library.

## property: FullConfig.configFile
- type: ?<[string]>

Path to the configuration file used to run the tests. The value is an empty string if no config file was used.

## property: FullConfig.failOnFlakyTests
- type: <[boolean]>

See [`property: TestConfig.failOnFlakyTests`].

## property: FullConfig.filteredProjects
- type: <[Array]<[FullProject]>>

List of projects that were selected to run, after applying the `--project` command line filter. When no filter is specified, this is the same as [`property: FullConfig.projects`].

## property: FullConfig.forbidOnly
- type: <[boolean]>

See [`property: TestConfig.forbidOnly`].

## property: FullConfig.fullyParallel
- type: <[boolean]>

See [`property: TestConfig.fullyParallel`].

## property: FullConfig.globalSetup
- type: <[null]|[string]>

See [`property: TestConfig.globalSetup`].

## property: FullConfig.globalTeardown
- type: <[null]|[string]>

See [`property: TestConfig.globalTeardown`].

## property: FullConfig.globalTimeout
- type: <[int]>

See [`property: TestConfig.globalTimeout`].

## property: FullConfig.grep
- type: <[RegExp]|[Array]<[RegExp]>>

See [`property: TestConfig.grep`].

## property: FullConfig.grepInvert
- type: <[null]|[RegExp]|[Array]<[RegExp]>>

See [`property: TestConfig.grepInvert`].

## property: FullConfig.maxFailures
- type: <[int]>

See [`property: TestConfig.maxFailures`].

## property: FullConfig.metadata
- type: <[Metadata]>

See [`property: TestConfig.metadata`].

## property: FullConfig.preserveOutput
- type: "PreserveOutput" <"always"|"never"|"failures-only">

See [`property: TestConfig.preserveOutput`].

## property: FullConfig.projects
- type: <[Array]<[FullProject]>>

List of resolved projects.

## property: FullConfig.quiet
- type: <[boolean]>

See [`property: TestConfig.quiet`].

## property: FullConfig.reporter
- type: "BuiltInReporter" <[string]|[Array]<[Object]>|"list"|"dot"|"failures"|"line"|"github"|"json"|"junit"|"null"|"html"|"blob"|"perfetto">
  - `0` <[string]> Reporter name or module or file path
  - `1` <[Object]> An object with reporter options if any

See [`property: TestConfig.reporter`].

## property: FullConfig.reportSlowTests
- type: <[null]|[Object]>
  - `max` <[int]> The maximum number of slow test files to report.
  - `threshold` <[float]> Test file duration in milliseconds that is considered slow.

See [`property: TestConfig.reportSlowTests`].

## property: FullConfig.rootDir
- type: <[string]>

Base directory for all relative paths used in the reporters.

## property: FullConfig.shard
- type: <[null]|[Object]>
  - `total` <[int]> The total number of shards.
  - `current` <[int]> The index of the shard to execute, one-based.

See [`property: TestConfig.shard`].

## property: FullConfig.tags
- type: <[Array]<[string]>>

Resolved global tags. See [`property: TestConfig.tag`].

## property: FullConfig.updateSnapshots
- type: "UpdateSnapshots" <"all"|"changed"|"missing"|"none"|"default">

See [`property: TestConfig.updateSnapshots`].

## property: FullConfig.updateSourceMethod
- type: "UpdateSourceMethod" <"overwrite"|"3way"|"patch">

See [`property: TestConfig.updateSourceMethod`].

## property: FullConfig.version
- type: <[string]>

Playwright version.

## property: FullConfig.webServer
- type: <[null]|[Object]>

See [`property: TestConfig.webServer`].

## property: FullConfig.workers
- type: <[int]>

See [`property: TestConfig.workers`].
