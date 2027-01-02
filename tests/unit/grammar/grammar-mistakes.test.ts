/** What a grammar text with a common mistake says (lib/grammar/asset.ts): the line, and what to write instead. */
import {expect, test} from 'vitest'
import {parseGrammarText} from '../../../generators/src/lib/grammar/index.js'

test.each([
    ['A --> Split(Y) { 1: Mat("Steel") I("Box") | ~1: B }', 'grammar:1: A: between { and } only names of rules can stand. Give `Mat("Steel") I("Box")` a rule of its own, and put its name here'],
    ['A --> Split(Y) { 1: I("Box") }', 'Give `I("Box")` a rule of its own'],
    ['A --> Repeat(X, 2) { Size(1, 1, 1) B }', 'Give `Size(1, 1, 1) B` a rule of its own'],
    ['A -> B', 'grammar:1: a rule\'s arrow has two dashes: A --> …'],
    ['A B', 'grammar:1: a rule is written A --> its steps'],
    ['A --> Extrud(3) B', 'A: Extrud is no step (Extrude?), so it is taken for another rule, and nothing can come after that'],
    ['A --> Split(Y) { 1: B | 2: C', 'A: a { is not closed with }'],
    ['Lot --> A\nA --> Size(1, 2 B', 'grammar:2: A: a ( is not closed with )'],
])('%s', (text, says) => {
    expect(() => parseGrammarText(text)).toThrow(says)
})

test('what is right still parses: arguments, conditions, groups, strings with braces', () => {
    for (const text of ['A(r) --> Split(X) { ~1: B(r + 1) | { 0.3: C | ~1: D }* | 2: NIL }', 'A --> when(scope.x > 2): Repeat(X, 1) { B } | else: Mat("a{b") I("Box")', 'A --> 30% B | 70% C', 'A --> Comp(Faces) { Top: B | Side: C }']) expect(() => parseGrammarText(text), text).not.toThrow()
})
