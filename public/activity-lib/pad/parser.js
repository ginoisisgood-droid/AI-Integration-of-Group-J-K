/*
 * parser.js — tokenizer and recursive-descent parser for the activity-diagram
 * subset of the instructor's process algebra grammar.
 *
 *   parseProcessAlgebra(source) -> AST   (throws AD.ParseError)
 *
 * AST records (plain objects):
 *   {type:'prefix', id, next}                     i . s   /  i strict s
 *   {type:'sequence'|'alt'|'par', branches, guards}  s >> s ..., s alt [g1,g2] s ..., s par s ...
 *   {type:'fork', branches}                       fork(expr, expr, ...)
 *   {type:'join', cond}                           join  /  join[cond]
 *   {type:'loop', min, max, cond, body}           (loop(min,max)[cond]: expr)
 *   {type:'ref', name}                            ref A
 *   {type:'raise', name}                          raise["E"]
 *   {type:'group', attrs, body}                   ([attr, ...]: expr)
 *   {type:'continue', symbol}                     C  ©
 *   {type:'terminate', symbol}                    0  ◉
 * Group attributes:
 *   {kind:'activityFinal'}
 *   {kind:'swimlanes', group, names, object}
 *   {kind:'inlane'|'notinlane', group, names}
 *   {kind:'interrupt'|'accept'|'catch', handlers:[{event, body}]}
 *
 * Syntax that belongs only to sequence or state-machine diagrams is rejected
 * with an explicit message instead of being guessed.
 */
(function (root) {
  'use strict';
  const AD = (root.PrettyAD = root.PrettyAD || {});

  class ParseError extends Error {
    constructor(message, source, position) {
      const before = source.slice(0, position);
      const line = before.split('\n').length;
      const column = position - before.lastIndexOf('\n');
      super(`${message} (line ${line}, column ${column})`);
      this.name = 'ParseError';
      this.position = position;
      this.line = line;
      this.column = column;
    }
  }

  const TOKEN = /\s+|"(?:\\.|[^"\\])*"|>>|[◉©]|[A-Za-z_][A-Za-z0-9_]*|\d+|[^\s]/gu;

  function tokenize(source) {
    const tokens = [];
    for (const m of source.matchAll(TOKEN)) {
      if (!/^\s+$/.test(m[0])) tokens.push({ value: m[0], pos: m.index });
    }
    return tokens;
  }

  /** Split "a, b(c, d), e" on top-level commas (used for alt guard lists). */
  function splitTopLevel(text) {
    const parts = [];
    let depth = 0, start = 0, quote = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quote) { if (c === '\\') i++; else if (c === '"') quote = false; continue; }
      if (c === '"') quote = true;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth--;
      else if (c === ',' && depth === 0) { parts.push(text.slice(start, i).trim()); start = i + 1; }
    }
    parts.push(text.slice(start).trim());
    return parts;
  }

  const TERMINALS = { 'C': 'continue', '©': 'continue', '0': 'terminate', '◉': 'terminate' };
  const CHAIN_OPS = ['>>', 'alt', 'par'];
  const SD_SMD_ONLY = {
    pseudo: 'state-machine pseudostates', entry: 'state-machine entry behaviour',
    exit: 'state-machine exit behaviour', do: 'state-machine do behaviour',
    neg: 'sequence-diagram combined fragment', critical: 'sequence-diagram combined fragment',
    opt: 'sequence-diagram combined fragment', break: 'sequence-diagram combined fragment',
    assert: 'sequence-diagram combined fragment', ignore: 'sequence-diagram combined fragment',
    consider: 'sequence-diagram combined fragment', seq: 'sequence-diagram weak sequencing',
    defer: 'state-machine attribute', invariant: 'state-machine attribute'
  };

  class Parser {
    constructor(source) {
      this.source = String(source);
      this.tokens = tokenize(this.source);
      this.k = 0;
      this.depth = 0;
    }

    peek(offset = 0) { const t = this.tokens[this.k + offset]; return t ? t.value : '<end>'; }
    at(value) { return this.peek() === value; }
    pos() { const t = this.tokens[this.k]; return t ? t.pos : this.source.length; }
    fail(message, position = this.pos()) { throw new ParseError(message, this.source, position); }
    take() {
      if (this.k >= this.tokens.length) this.fail('Unexpected end of input');
      return this.tokens[this.k++].value;
    }
    eat(value) { if (this.at(value)) { this.k++; return true; } return false; }
    expect(value, what) {
      if (!this.eat(value)) this.fail(`Expected "${value}"${what ? ' ' + what : ''} but found "${this.peek()}"`);
    }

    name() {
      const start = this.pos();
      const v = this.take();
      if (!v.startsWith('"')) this.fail(`Expected a quoted name like "Name" but found ${v}`, start);
      const value = JSON.parse(v);
      if (!value.trim()) this.fail('A quoted name must not be empty', start);
      return value;
    }

    identifier(what) {
      const start = this.pos();
      const v = this.take();
      if (!/^[A-Za-z_]\w*$/.test(v)) this.fail(`Expected ${what || 'an identifier'} but found "${v}"`, start);
      return v;
    }

    /** Read "[ ... ]" and return the raw text inside, keeping nested brackets. */
    bracket() {
      const open = this.pos();
      this.expect('[');
      const start = this.pos();
      const stack = ['['];
      const pairs = { '[': ']', '(': ')', '{': '}' };
      while (this.k < this.tokens.length) {
        const t = this.tokens[this.k++];
        if (pairs[t.value]) stack.push(t.value);
        else if ([']', ')', '}'].includes(t.value)) {
          const top = stack.pop();
          if (pairs[top] !== t.value) this.fail('Mismatched bracket', t.pos);
          if (!stack.length) return this.source.slice(start, t.pos).trim();
        }
      }
      return this.fail('Unclosed "["', open);
    }

    parse() {
      if (!this.tokens.length) this.fail('The process algebra expression is empty', 0);
      const ast = this.expr();
      if (this.k < this.tokens.length) {
        const extra = this.peek();
        if (CHAIN_OPS.includes(extra)) this.fail(`Mixed chain operators need parentheses: add ( ) around the part before "${extra}"`);
        if (extra === ')') this.fail('Unmatched ")"');
        this.fail(`Unexpected "${extra}"`);
      }
      return ast;
    }

    expr() {
      if (++this.depth > 200) this.fail('Expression is nested too deeply');
      const first = this.s();
      let result = first;
      const op = this.peek();
      if (CHAIN_OPS.includes(op)) {
        const branches = [first];
        let guards = [];
        this.take();
        if (op === 'alt' && this.at('[')) {
          const at = this.pos();
          guards = splitTopLevel(this.bracket());
          if (guards.length !== 2 || guards.some((g) => !g)) this.fail('alt [cond, cond] needs exactly two non-empty guard conditions', at);
        }
        branches.push(this.s());
        while (this.eat(op)) branches.push(this.s());
        result = { type: op === '>>' ? 'sequence' : op, branches, guards };
      }
      this.depth--;
      return result;
    }

    s() {
      const start = this.pos();
      const t = this.peek();
      if (t === '<end>') this.fail('Expected a process but the input ended');
      if (TERMINALS[t]) { this.take(); return { type: TERMINALS[t], symbol: t }; }

      if (this.eat('(')) {
        if (this.at('[')) return this.group();
        if (this.eat('loop')) return this.loop();
        if (SD_SMD_ONLY[this.peek()]) this.unsupported(this.peek());
        const body = this.expr();
        this.expect(')', 'to close "("');
        return body;
      }
      if (this.eat('ref')) return { type: 'ref', name: this.identifier('a process name after ref') };
      if (this.eat('raise')) {
        this.expect('[', 'after raise');
        const name = this.name();
        this.expect(']', 'after the exception name');
        return { type: 'raise', name };
      }
      if (this.eat('fork')) {
        this.expect('(', 'after fork');
        const branches = [this.expr()];
        this.expect(',', '— fork needs at least two branches separated by ","');
        branches.push(this.expr());
        while (this.eat(',')) branches.push(this.expr());
        this.expect(')', 'to close fork(');
        return { type: 'fork', branches };
      }
      if (this.eat('join')) return { type: 'join', cond: this.at('[') ? this.bracket() : '' };
      if (SD_SMD_ONLY[t]) this.unsupported(t);
      if (t === '>>' || t === 'alt' || t === 'par') this.fail(`"${t}" needs a process on its left`);

      const id = this.identifier('an interaction name, C, 0, ◉, ref, raise, fork, join or "("');
      if (this.at('seq')) this.unsupported('seq');
      if (!this.eat('.') && !this.eat('strict')) this.fail(`Interaction ${id} must be followed by "." or strict (e.g. ${id} . C)`, start + id.length);
      return { type: 'prefix', id, next: this.s() };
    }

    unsupported(word) {
      this.fail(`"${word}" is ${SD_SMD_ONLY[word]} syntax and is not part of activity diagrams`);
    }

    group() {
      this.expect('[');
      const attrs = [];
      if (!this.at(']')) {
        attrs.push(this.attr());
        while (this.eat(',')) attrs.push(this.attr());
      }
      this.expect(']', 'to close the attribute list');
      this.expect(':', 'after the attribute list');
      const body = this.expr();
      this.expect(')', 'to close the attributed group');
      return { type: 'group', attrs, body };
    }

    loop() {
      let min = null, max = null, cond = '';
      if (this.eat('(')) {
        const at = this.pos();
        const values = [this.take()];
        if (this.eat(',')) values.push(this.take());
        if (values.some((v) => !/^\d+$/.test(v))) this.fail('loop bounds must be non-negative integers', at);
        this.expect(')', 'to close loop bounds');
        if (values.length === 2) { min = Number(values[0]); max = Number(values[1]); }
        else max = Number(values[0]);
        if (min != null && min > max) this.fail('loop minimum is larger than its maximum', at);
      }
      if (this.at('[')) cond = this.bracket();
      this.expect(':', 'after loop');
      const body = this.expr();
      this.expect(')', 'to close the loop');
      return { type: 'loop', min, max, cond, body };
    }

    attr() {
      const start = this.pos();
      const kind = this.peek();
      if (kind.startsWith('"')) this.fail('Named state attributes belong to state machines, not activity diagrams');
      this.take();
      if (kind === 'activityFinal') return { kind };
      if (kind === 'swimlanes' || kind === 'inlane' || kind === 'notinlane') {
        this.expect('[', 'after ' + kind);
        let group = '';
        if (kind === 'swimlanes' && this.eat('object')) { this.expect(']'); return { kind, group, names: [], object: true }; }
        let first = this.name();
        if (this.eat(':')) {
          group = first;
          if (kind === 'swimlanes' && this.eat('object')) { this.expect(']'); return { kind, group, names: [], object: true }; }
          first = this.name();
        }
        const names = [first];
        while (this.eat(',')) names.push(this.name());
        this.expect(']', 'to close ' + kind);
        if (new Set(names).size !== names.length) this.fail(`${kind} lists the same partition twice`, start);
        return { kind, group, names };
      }
      if (kind === 'interrupt' || kind === 'accept' || kind === 'catch') {
        this.expect('[', 'after ' + kind);
        const handlers = [];
        do {
          const event = kind === 'catch' ? this.name() : this.identifier('an interaction name for the event');
          this.expect(':', `after ${kind} event`);
          handlers.push({ event, body: this.expr() });
        } while (this.eat(','));
        this.expect(']', 'to close ' + kind);
        if (kind === 'catch' && new Set(handlers.map((h) => h.event)).size !== handlers.length) this.fail('catch lists the same exception twice', start);
        return { kind, handlers };
      }
      if (SD_SMD_ONLY[kind]) this.unsupported(kind);
      return this.fail(`Unknown activity-diagram attribute "${kind}"`, start);
    }
  }

  function parseProcessAlgebra(source) {
    return new Parser(source).parse();
  }

  AD.ParseError = ParseError;
  AD.tokenize = tokenize;
  AD.parseProcessAlgebra = parseProcessAlgebra;
})(typeof globalThis !== 'undefined' ? globalThis : this);
