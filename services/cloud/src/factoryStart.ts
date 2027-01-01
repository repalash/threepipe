/**
 * The branches an empty project of the factory begins with (src/factory.ts): each asks one thing. Four of them also have a question for
 * the person. With the sentence that says what the project is, these are the five questions every project starts with: an answer is the
 * first decision of its branch, and a question without one stays open there (`ask`).
 */
const ask = (id: string, name: string, says: string, question?: string) => ({id, kind: 'branch', name, says, question})

const IDEA = ask('idea', 'Idea', 'What is it, for whom, and how should it feel?', 'What must be in it, and what must never be? Is there something already?')
const LOOK = ask('look', 'Look', 'What do the light, the air and the surfaces look like?', 'What should it look and feel like? Pictures, links, other games or apps, or words. What is good about each?')
const SCREENS = ask('screens', 'Screens', 'What does one read and press?')
const RUNNING = ask('running', 'Running', 'What has to work on every device?', 'Who is it for, and where do they use it? On what device, alone or together, for how long?')

export const BRANCHES = {
    game: [
        IDEA, LOOK,
        ask('world', 'World', 'Where does it happen?'),
        ask('hero', 'Hero', 'Who or what does one move?'),
        ask('play', 'Play', 'What does one do, and why again?', 'What does one do in the first minute?'),
        SCREENS,
        ask('sound', 'Sound', 'What does one hear?'),
        RUNNING,
    ],
    app: [
        IDEA, LOOK, SCREENS,
        ask('actions', 'What it does', 'What can one do with it?', 'What does one come with, and what does one leave with?'),
        ask('things', 'What is in it', 'What does one work with, and what comes with it?'),
        RUNNING,
    ],
}
