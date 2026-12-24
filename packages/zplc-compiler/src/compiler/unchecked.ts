/**
 * What a build that passes did not read (R4-25)
 *
 * SPDX-License-Identifier: MIT
 *
 * The code of a block or a method is generated where it is called, so a body that nothing calls is parsed and not checked: an
 * undeclared name in it is no error of the build. A function is always generated, and a block with no body has nothing to check.
 */

import type { CompilationUnit, Program, Statement } from './ast.ts';

export interface UncheckedCode {
    kind: 'program' | 'function-block' | 'method';
    /** The name of the declaration; `Block.Method` for a method. */
    name: string;
    sourceRef?: string;
    line: number;
    column: number;
    /** A variable of the project has the type of the block, or another block extends it. */
    used: boolean;
}

/** The types that variables have and that blocks extend, in lower case. */
function usedTypes(unit: CompilationUnit): Set<string> {
    const used = new Set<string>();
    const visit = (node: unknown): void => {
        if (Array.isArray(node)) return node.forEach(visit);
        if (node === null || typeof node !== 'object') return;
        const { dataType } = node as { dataType?: unknown };
        const named = typeof dataType === 'object' && dataType !== null ? (dataType as { elementType?: unknown }).elementType : dataType;
        if (typeof named === 'string') used.add(named.toLowerCase());
        Object.values(node).forEach(visit);
    };
    visit([unit.globalVars, unit.typeDefinitions, unit.programs.map((program) => program.varBlocks)]);
    for (const { inputs, locals } of unit.functions) visit([inputs, locals]);
    for (const block of unit.functionBlocks) {
        visit([block.inputs, block.outputs, block.inouts, block.locals]);
        for (const method of block.methods) visit([method.inputs, method.outputs, method.locals]);
        if (block.extends) used.add(block.extends.toLowerCase());
    }
    return used;
}

export function uncheckedProgram(program: Program, sourceRef: string): UncheckedCode {
    return { kind: 'program', name: program.name, sourceRef, line: program.line, column: program.column, used: false };
}

/** The blocks and methods with a body that no generated code runs. */
export function uncheckedBlocks(unit: CompilationUnit, generated: ReadonlySet<readonly Statement[]>): UncheckedCode[] {
    const used = usedTypes(unit);
    const left = (body: readonly Statement[]) => body.length > 0 && !generated.has(body);
    return unit.functionBlocks.flatMap((block): UncheckedCode[] => {
        const isUsed = used.has(block.name.toLowerCase());
        const of = (kind: UncheckedCode['kind'], name: string, at: { line: number; column: number }): UncheckedCode => ({
            kind,
            name,
            ...(block.sourceRef === undefined ? {} : { sourceRef: block.sourceRef }),
            line: at.line,
            column: at.column,
            used: isUsed,
        });
        const methods = block.methods.filter((method) => left(method.body));
        // a block that nothing uses is said once, with its methods in it
        if (!isUsed) return left(block.body) || methods.length > 0 ? [of('function-block', block.name, block)] : [];
        return [
            ...(left(block.body) ? [of('function-block', block.name, block)] : []),
            ...methods.map((method) => of('method', `${block.name}.${method.name}`, method)),
        ];
    });
}
