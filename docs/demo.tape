Output docs/demo.gif

Set Shell "bash"
Set FontSize 14
Set Width 1120
Set Height 660
Set Padding 20
Set Theme "TokyoNight"
Set TypingSpeed 25ms
Set Framerate 24

Hide
Type `codegraph-mcp() { node ./dist/cli/index.js "$@"; }`
Enter
Type "export PS1='$ '"
Enter
Type "clear"
Enter
Sleep 300ms
Show

Type "# Deterministic blast radius on uncommitted TS changes (WASM Tree-sitter)"
Enter
Sleep 400ms
Type `codegraph-mcp analyze . --exclude tests --no-cochange | jq '{`
Enter
Type `  analyzedFiles, parseErrors: (.parseErrors | length), cycleEdges: (.cycleEdges | length),`
Enter
Type `  diff: { changedCount: .diff.changedCount, affectedCount: .diff.affectedCount,`
Enter
Type `          maxDepth: .diff.maxDepth, blastRatio: (.diff.blastRatio * 100 | round / 100),`
Enter
Type `          distances: .diff.distances } }'`
Enter
Sleep 5000ms
