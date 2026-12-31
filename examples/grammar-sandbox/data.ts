// The data. All of it can be changed on the page; it is as here again when the page is loaded anew.
export const data = {
    // table 1, for lookup: a name, and what is known about it
    table: {
        'middle': {x: 0, z: 0},
        'north corner': {x: 50, z: -50},
    } as Record<string, any>,

    // table 2, in place of the model: a prompt, and the actions it answers with
    responses: {
        'go to the middle': [{lookup: {query: 'middle'}}],
        '{"middle":{"x":0,"z":0}}': [{move: {x: 0, z: 0}}],
    } as Record<string, any>,

    // the actions, as the model is told about them
    actions: {
        move: 'Walk to a position. x and z are numbers that the user gave or that lookup returned.',
        lookup: 'Get the x and z of a named place, such as the middle or a corner. Call this first when the user names a place.',
    },

    // what the model is told before anything else
    instructions: 'You are a character on a flat land. To go to a named place, call lookup first, then call move with the x and z it returned.',
}
