# Windows installer check

Use an isolated Windows test account with a graphical desktop and no existing ZeitPal installation. The script downloads the public pilot, checks its pinned SHA-256 hash, performs a silent install, starts the browser sign-in flow, checks the loopback listener, relaunches the app and removes the test install. It never supplies credentials. The test VM should be discarded after the job.

The GitHub Actions Windows release check uses this same script. For LambdaTest HyperExecute, configure [the CLI environment](https://www.testmuai.com/support/docs/hyperexecute-environment-variable-setup/) on the calling computer. Keep credentials outside this directory. Run the CLI from this folder so only the test bundle goes to the Windows runner.

```sh
cd apps/desktop/tests/windows
hyperexecute --config hyperexecute.yaml
```

The installer runs silently, so the check does not exercise SmartScreen or interactive installation prompts. Use a separate test workspace for sign-in, application switching and checking reported time.
