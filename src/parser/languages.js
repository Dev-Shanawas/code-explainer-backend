const LOOP_METHODS = [
  'map',
  'filter',
  'forEach',
  'reduce',
  'reduceRight',
  'some',
  'every',
  'find',
  'findIndex',
  'flatMap',
];

const words = (text) => new Set(text.split(' '));

/** What each syntax-tree node type means, per language. */
export const LANGUAGES = {
  python: {
    label: 'Python',
    grammar: 'tree-sitter-python.wasm',
    functions: words('function_definition lambda'),
    classes: words('class_definition'),
    methodOwners: words('class_definition'),
    loops: words('for_statement while_statement'),
    comprehensions: words(
      'list_comprehension set_comprehension dictionary_comprehension generator_expression',
    ),
    branches: words(
      'if_statement elif_clause match_statement try_statement conditional_expression',
    ),
    calls: words('call'),
    identifiers: words('identifier'),
    strings: words('string'),
    memberAccess: { type: 'attribute', object: 'object', property: 'attribute' },
    selfNames: words('self cls'),
    loopMethods: new Set(),
    keywords: words(
      'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda match case nonlocal not or pass raise return try while with yield self',
    ),
  },
  javascript: {
    label: 'JavaScript',
    grammar: 'tree-sitter-javascript.wasm',
    functions: words(
      'function_declaration function_expression generator_function_declaration generator_function arrow_function method_definition',
    ),
    classes: words('class_declaration class'),
    methodOwners: words('class_declaration class object'),
    loops: words('for_statement for_in_statement while_statement do_statement'),
    comprehensions: new Set(),
    branches: words('if_statement switch_statement try_statement ternary_expression'),
    calls: words('call_expression new_expression'),
    identifiers: words(
      'identifier property_identifier shorthand_property_identifier shorthand_property_identifier_pattern private_property_identifier statement_identifier',
    ),
    strings: words('string template_string'),
    memberAccess: { type: 'member_expression', object: 'object', property: 'property' },
    selfNames: words('this'),
    loopMethods: new Set(LOOP_METHODS),
    keywords: words(
      'async await break case catch class const continue debugger default delete do else export extends false finally for from function get if import in instanceof let new null of return set static super switch this throw true try typeof undefined var void while with yield',
    ),
  },
};
