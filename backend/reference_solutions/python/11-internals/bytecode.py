"""Looking at a function's bytecode."""

import dis


def opnames(func) -> list[str]:
    return [ins.opname for ins in dis.get_instructions(func)]
