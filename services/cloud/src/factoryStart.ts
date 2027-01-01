/** The branches an empty project of the factory begins with (src/factory.ts): each asks one question. */
const ask = (id: string, name: string, says: string) => ({id, kind: 'branch', name, says})

const IDEA = ask('idea', 'Idea', 'What is it, for whom, and how should it feel?')
const LOOK = ask('look', 'Look', 'What do the light, the air and the surfaces look like?')
const SCREENS = ask('screens', 'Screens', 'What does one read and press?')
const RUNNING = ask('running', 'Running', 'What has to work on every device?')

export const BRANCHES = {
    game: [
        IDEA, LOOK,
        ask('world', 'World', 'Where does it happen?'),
        ask('hero', 'Hero', 'Who or what does one move?'),
        ask('play', 'Play', 'What does one do, and why again?'),
        SCREENS,
        ask('sound', 'Sound', 'What does one hear?'),
        RUNNING,
    ],
    app: [
        IDEA, LOOK, SCREENS,
        ask('actions', 'What it does', 'What can one do with it?'),
        ask('things', 'What is in it', 'What does one work with, and what comes with it?'),
        RUNNING,
    ],
}
