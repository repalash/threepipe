// The data. All of it can be changed on the page; it is as here again when the page is loaded anew.
export const data = {
    // table 1, for lookup: a name, and what is known about it
    table: {
        'middle': {x: 0, z: 0},
        'north corner': {x: 50, z: -50},
    } as Record<string, any>,

    // table 2, in place of the model: the whole text that goes in, and the text that comes out. (Both are what the real model read and wrote)
    responses: {
        [`<|im_start|>system
You are a character on a flat land. To go to a named place, call lookup first, then call move with the x and z it returned.

# Tools

You may call one or more functions to assist with the user query.

You are provided with function signatures within <tools></tools> XML tags:
<tools>
{"type": "function", "function": {"name": "move", "description": "Walk to a position. x and z are numbers that the user gave or that lookup returned.", "parameters": {"type": "object", "properties": {"x": {"type": "number"}, "z": {"type": "number"}}, "required": ["x", "z"]}}}
{"type": "function", "function": {"name": "lookup", "description": "Get the x and z of a named place, such as the middle or a corner. Call this first when the user names a place.", "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}}}
</tools>

For each function call, return a json object with function name and arguments within <tool_call></tool_call> XML tags:
<tool_call>
{"name": <function-name>, "arguments": <args-json-object>}
</tool_call><|im_end|>
<|im_start|>user
go to the middle<|im_end|>
<|im_start|>assistant
<think>

</think>

`]:
`<tool_call>
{"name": "lookup", "arguments": {"query": "middle"}}
</tool_call>`,

        [`<|im_start|>system
You are a character on a flat land. To go to a named place, call lookup first, then call move with the x and z it returned.

# Tools

You may call one or more functions to assist with the user query.

You are provided with function signatures within <tools></tools> XML tags:
<tools>
{"type": "function", "function": {"name": "move", "description": "Walk to a position. x and z are numbers that the user gave or that lookup returned.", "parameters": {"type": "object", "properties": {"x": {"type": "number"}, "z": {"type": "number"}}, "required": ["x", "z"]}}}
{"type": "function", "function": {"name": "lookup", "description": "Get the x and z of a named place, such as the middle or a corner. Call this first when the user names a place.", "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}}}
</tools>

For each function call, return a json object with function name and arguments within <tool_call></tool_call> XML tags:
<tool_call>
{"name": <function-name>, "arguments": <args-json-object>}
</tool_call><|im_end|>
<|im_start|>user
go to the middle<|im_end|>
<|im_start|>assistant
<tool_call>
{"name": "lookup", "arguments": {"query": "middle"}}
</tool_call><|im_end|>
<|im_start|>user
<tool_response>
{"middle":{"x":0,"z":0}}
</tool_response><|im_end|>
<|im_start|>assistant
<think>

</think>

`]:
`<tool_call>
{"name": "move", "arguments": {"x": 0, "z": 0}}
</tool_call>`,
    } as Record<string, string>,

    // the actions, as the model is told about them
    actions: {
        move: {description: 'Walk to a position. x and z are numbers that the user gave or that lookup returned.', parameters: {x: 'number', z: 'number'}},
        lookup: {description: 'Get the x and z of a named place, such as the middle or a corner. Call this first when the user names a place.', parameters: {query: 'string'}},
    } as Record<string, {description: string, parameters: Record<string, string>}>,

    // what the model is told before anything else
    instructions: 'You are a character on a flat land. To go to a named place, call lookup first, then call move with the x and z it returned.',
}
