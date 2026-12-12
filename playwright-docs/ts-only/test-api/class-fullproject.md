# class: FullProject

Runtime representation of the test project configuration. It is accessible in the tests via [`property: TestInfo.project`] and [`property: WorkerInfo.project`] and is passed to the test reporters. To see the format of the project in the Playwright configuration file please see [TestProject] instead.

## property: FullProject.dependencies
- type: <[Array]<[string]>>

See [`property: TestProject.dependencies`].

## property: FullProject.grep
- type: <[RegExp]|[Array]<[RegExp]>>

See [`property: TestProject.grep`].

## property: FullProject.grepInvert
- type: <[null]|[RegExp]|[Array]<[RegExp]>>

See [`property: TestProject.grepInvert`].

## property: FullProject.ignoreSnapshots
- type: <[boolean]>

See [`property: TestProject.ignoreSnapshots`].

## property: FullProject.metadata
- type: <[Metadata]>

See [`property: TestProject.metadata`].

## property: FullProject.name
- type: <[string]>

See [`property: TestProject.name`].

## property: FullProject.snapshotDir
- type: <[string]>

See [`property: TestProject.snapshotDir`].

## property: FullProject.outputDir
- type: <[string]>

See [`property: TestProject.outputDir`].

## property: FullProject.repeatEach
- type: <[int]>

See [`property: TestProject.repeatEach`].

## property: FullProject.retries
- type: <[int]>

See [`property: TestProject.retries`].

## property: FullProject.teardown
- type: ?<[string]>

See [`property: TestProject.teardown`].

## property: FullProject.testDir
- type: <[string]>

See [`property: TestProject.testDir`].

## property: FullProject.testIgnore
- type: <[string]|[RegExp]|[Array]<[string]|[RegExp]>>

See [`property: TestProject.testIgnore`].

## property: FullProject.testMatch
- type: <[string]|[RegExp]|[Array]<[string]|[RegExp]>>

See [`property: TestProject.testMatch`].

## property: FullProject.timeout
- type: <[int]>

See [`property: TestProject.timeout`].

## property: FullProject.use
- type: <[Fixtures]>

See [`property: TestProject.use`].
