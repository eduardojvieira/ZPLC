/**
 * @file zplc_core.h
 * @brief ZPLC Core Runtime Public API
 *
 * SPDX-License-Identifier: MIT
 *
 * This header declares the public interface for the ZPLC Virtual Machine.
 * 
 * The API supports two usage patterns:
 * 
 * 1. **Legacy Singleton API** (zplc_core_*): Uses a default VM instance.
 *    Simple to use for single-task applications.
 * 
 * 2. **Instance-based API** (zplc_vm_*): Each task gets its own VM instance.
 *    Required for multi-task scheduling where each task has private state.
 *
 * Memory Model:
 *   - IPI/OPI: Shared across all VM instances (synchronized by scheduler)
 *   - Work/Retain: Shared (tasks coordinate via addresses)
 *   - Stack/CallStack/PC: Private per VM instance
 *   - Code: Shared (multiple VMs can reference same code with different entry points)
 */

#ifndef ZPLC_CORE_H
#define ZPLC_CORE_H

#include <stdint.h>
#include <stddef.h>
#include <zplc_loader.h>
#include "zplc_isa.h"

/* Logical instruction bound for production scan cycles.  Zephyr projects can
 * override this through Kconfig; standalone hosts use the conservative default.
 * This is not a physical watchdog or a WCET guarantee.
 *
 * The bound is in budget units, not in instructions (RT-006): an instruction costs one unit, and an opcode that
 * processes data costs one more for every ZPLC_VM_BYTES_PER_BUDGET_UNIT bytes it copies or compares, so that a
 * loop of string operations ends in a fault after the work a scan can do, not after the number of instructions
 * a scan of single-cycle opcodes can run. */
#ifndef ZPLC_VM_CYCLE_INSTRUCTION_BUDGET
#ifdef CONFIG_ZPLC_VM_CYCLE_INSTRUCTION_BUDGET
#define ZPLC_VM_CYCLE_INSTRUCTION_BUDGET CONFIG_ZPLC_VM_CYCLE_INSTRUCTION_BUDGET
#else
#define ZPLC_VM_CYCLE_INSTRUCTION_BUDGET 100000U
#endif
#endif

/** Bytes a string opcode (STRCPY, STRCAT, STRCMP) processes for one unit of the instruction budget (RT-006). */
#define ZPLC_VM_BYTES_PER_BUDGET_UNIT 4U

#ifndef ZPLC_FORCE_MAX_ENTRIES
/** Maximum number of independent forced ranges. */
#define ZPLC_FORCE_MAX_ENTRIES 8U
#endif

/** Maximum byte length of one forced range. */
#define ZPLC_FORCE_MAX_BYTES 260U

#ifdef __cplusplus
extern "C" {
#endif

/* ============================================================================
 * VM Instance Structure
 * ============================================================================
 * 
 * Each zplc_vm_t holds the private execution state for one PLC task.
 * Multiple VMs can execute concurrently (on different threads/work queues)
 * while sharing the same memory regions.
 */

/**
 * @brief VM instance structure.
 *
 * Contains all private state for one VM execution context.
 * Allocate statically or dynamically, then call zplc_vm_init().
 */
typedef struct {
  /* Execution state */
  uint16_t pc;        /**< Program counter */
  uint16_t sp;        /**< Stack pointer */
  uint16_t bp;        /**< Base pointer */
  uint8_t call_depth; /**< Current call nesting */
  uint8_t flags;      /**< Status flags */
  uint8_t error;      /**< Last error code */
  uint8_t halted;     /**< Execution stopped */

  /* Debugger state */
  uint8_t paused;                             /**< Paused at breakpoint */
  uint8_t resume_skip_breakpoint_once;        /**< Skip one breakpoint check after resume */
  uint8_t scan_resumed;                       /**< A paused scan was resumed: the next zplc_vm_run_cycle()
                                                   continues it instead of starting a new scan */
  uint8_t breakpoint_count;                   /**< Number of active breakpoints */
  uint16_t breakpoints[ZPLC_MAX_BREAKPOINTS]; /**< Breakpoint PC addresses */
  uint32_t scan_instructions;                 /**< Budget units the interrupted scan already spent of
                                                   ZPLC_VM_CYCLE_INSTRUCTION_BUDGET */
  uint32_t step_charge;                       /**< Units the instruction just executed cost beyond its own
                                                   one: the bytes a string opcode processed (RT-006) */
  uint32_t run_charge;                        /**< Units the last zplc_vm_run() charged */
  uint32_t scan_time_ms;                      /**< The time every instruction of the scan in progress sees
                                                   (RT-006); valid while scan_time_set is non-zero */
  uint8_t scan_time_set;                      /**< A scan is in progress and has latched its time */
  uint8_t scan_time_preset;                   /**< The scheduler gave the time of the scan that starts next */

  /* Private stacks */
  uint32_t stack[ZPLC_STACK_MAX_DEPTH];     /**< Evaluation stack */
  uint16_t call_stack[ZPLC_CALL_STACK_MAX]; /**< Return addresses */

  /* Code reference (points into shared code segment) */
  const uint8_t *code;  /**< Pointer to bytecode */
  uint32_t code_size;   /**< Size of bytecode */
  uint16_t entry_point; /**< Entry point offset */

  /* Task identification (set by scheduler) */
  uint16_t task_id;     /**< Task ID (0 = default) */
  uint8_t priority;     /**< Task priority */
  uint8_t reserved;     /**< Padding */
  uint16_t stack_limit; /**< Per-task evaluation stack limit */
} zplc_vm_t;

/* ============================================================================
 * Shared Memory Access
 * ============================================================================
 * 
 * These functions access the shared memory regions (IPI, OPI, Work, Retain).
 * In a multi-task environment, the scheduler must synchronize access.
 */

/**
 * @brief Initialize shared memory regions.
 *
 * Zeros IPI, OPI, Work, and Retain memory.
 * Call once at system startup, before creating any VM instances.
 *
 * @return 0 on success
 */
int zplc_mem_init(void);

/**
 * @brief Get pointer to shared memory region.
 *
 * @param base Base address (ZPLC_MEM_IPI_BASE, etc.)
 * @return Pointer to memory region, or NULL if invalid
 */
uint8_t *zplc_mem_get_region(uint16_t base);

/**
 * @brief Get pointer to code segment.
 *
 * @param offset Offset within code segment
 * @param size Size of code to access
 * @return Pointer to code, or NULL if out of bounds
 */
const uint8_t *zplc_mem_get_code(uint16_t offset, size_t size);

/**
 * @brief Get current loaded code size.
 *
 * @return Total bytes loaded in code segment
 */
uint32_t zplc_mem_get_code_size(void);

/* ============================================================================
 * VM Instance API (zplc_vm_*)
 * ============================================================================
 * 
 * Instance-based API for multi-task support. Each task creates and manages
 * its own zplc_vm_t. This is a low-level trusted-embedder API, not a product
 * artifact-admission boundary: the embedder owns verification before
 * supplying or modifying code.
 */

/**
 * @brief Initialize a VM instance.
 *
 * Resets all execution state. Does not allocate memory.
 * The zplc_vm_t struct must already be allocated.
 *
 * @param vm Pointer to VM instance
 * @return 0 on success
 */
int zplc_vm_init(zplc_vm_t *vm);

/**
 * @brief Configure VM to execute code at specified entry point.
 *
 * @note This low-level API is for trusted embedders and does not verify
 * bytecode. Product artifact-admission routes must use zplc_core_load or
 * zplc_core_load_tasks; embedders must verify before supplying or modifying
 * executable code.
 *
 * @param vm Pointer to VM instance
 * @param entry_point Offset within code segment
 * @param code_size Size of code for this task
 * @return 0 on success, negative on error
 */
int zplc_vm_set_entry(zplc_vm_t *vm, uint16_t entry_point, uint32_t code_size);

/**
 * @brief Execute a single instruction.
 *
 * @param vm Pointer to VM instance
 * @return ZPLC_VM_OK on success, error code otherwise
 */
int zplc_vm_step(zplc_vm_t *vm);

/**
 * @brief Run VM for a fixed number of instructions or until halted.
 *
 * @param vm Pointer to VM instance
 * @param max_instructions Maximum instructions (0 = unlimited)
 * @return Number of instructions executed, or negative error code
 */
int zplc_vm_run(zplc_vm_t *vm, uint32_t max_instructions);

/**
 * @brief Run a VM with a mandatory logical instruction bound.
 *
 * Unlike zplc_vm_run(), reaching the bound is a controlled VM watchdog fault.
 * A NULL VM or zero bound is rejected without changing VM state.
 *
 * @return Number of instructions executed, or negative VM error code.
 */
int zplc_vm_run_bounded(zplc_vm_t *vm, uint32_t max_instructions);

/**
 * @brief Run one complete PLC scan cycle.
 *
 * Normally this starts a new scan: it resets PC to the entry point and
 * executes with ZPLC_VM_CYCLE_INSTRUCTION_BUDGET. Exhausting that logical
 * bound returns -ZPLC_VM_WATCHDOG; it is not a physical watchdog or a WCET
 * guarantee.
 *
 * The exception is a scan that a breakpoint or OP_BREAK interrupted and that
 * zplc_vm_resume() then resumed (scan_resumed is set, the VM is neither paused
 * nor halted). That scan is continued, not restarted: PC, evaluation stack,
 * call stack and locals stay as the pause left them, and the budget covers
 * the whole scan, so the instructions spent before the pause still count.
 * Breakpoints reached later in the remainder, or at the same PC in a later
 * scan, pause again. If the VM is still paused (never resumed), the
 * interrupted scan is abandoned and a new scan starts at the entry point.
 *
 * Process-image inputs are read live by the instructions, not latched per
 * scan: whatever the caller writes to the input image while the scan is
 * paused is seen by the rest of that scan.
 *
 * @param vm Pointer to VM instance
 * @return Number of instructions executed by this call (only the remainder
 *         when a scan is continued), or negative error code. A non-negative
 *         result with zplc_vm_is_paused() true means the scan was interrupted,
 *         not completed.
 */
int zplc_vm_run_cycle(zplc_vm_t *vm);

/**
 * @brief Give the time (milliseconds) the scan that starts next latches, in place of the HAL tick.
 *
 * Time is latched once per scan (RT-006): every GET_TICKS of a scan pushes the same value. A scheduler that has
 * read its clock for the batch gives that reading, so that the system registers and the program agree. It applies
 * to the next scan zplc_vm_run_cycle() starts and not to one it continues, and only once.
 */
void zplc_vm_set_scan_time(zplc_vm_t *vm, uint32_t ms);

/**
 * @brief Reset VM for a new cycle without full init.
 *
 * Faster than zplc_vm_init() - only resets PC, SP, and status.
 * It also abandons an interrupted scan: the continuation armed by
 * zplc_vm_resume() is dropped, so the next zplc_vm_run_cycle() starts over.
 * Breakpoints and the one-shot breakpoint skip are preserved.
 *
 * @param vm Pointer to VM instance
 */
void zplc_vm_reset_cycle(zplc_vm_t *vm);

/**
 * @brief Get VM error code.
 *
 * @param vm Pointer to VM instance
 * @return Error code
 */
int zplc_vm_get_error(const zplc_vm_t *vm);

/**
 * @brief Check if VM is halted.
 *
 * @param vm Pointer to VM instance
 * @return 1 if halted, 0 if running
 */
int zplc_vm_is_halted(const zplc_vm_t *vm);

/**
 * @brief Get stack value.
 *
 * @param vm Pointer to VM instance
 * @param index Stack index (0 = bottom)
 * @return Stack value, or 0 if out of bounds
 */
uint32_t zplc_vm_get_stack(const zplc_vm_t *vm, uint16_t index);

/**
 * @brief Get stack pointer.
 *
 * @param vm Pointer to VM instance
 * @return Stack pointer
 */
uint16_t zplc_vm_get_sp(const zplc_vm_t *vm);

/**
 * @brief Get program counter.
 *
 * @param vm Pointer to VM instance
 * @return Program counter
 */
uint16_t zplc_vm_get_pc(const zplc_vm_t *vm);

/* ============================================================================
 * Debugger API (zplc_vm_* breakpoints)
 * ============================================================================
 * 
 * Functions for debugging support: breakpoints, pause/resume, single-step.
 * These are used by the IDE debugger (WASM simulation or serial debug).
 */

/**
 * @brief Check if VM is paused at a breakpoint.
 *
 * @param vm Pointer to VM instance
 * @return 1 if paused, 0 if running or halted
 */
int zplc_vm_is_paused(const zplc_vm_t *vm);

/**
 * @brief Resume execution after a breakpoint pause.
 *
 * Clears the paused flag so the next zplc_vm_step() continues execution, and
 * arms a one-shot skip of the breakpoint at the current PC.
 *
 * If the VM was paused, the scan it interrupted is marked as resumed: the next
 * zplc_vm_run_cycle() continues that scan from the preserved PC and stacks
 * instead of restarting at the entry point (see zplc_vm_run_cycle()). Resuming
 * a VM that is not paused arms only the breakpoint skip. The mark is dropped by
 * zplc_vm_reset_cycle(), zplc_vm_set_entry(), zplc_vm_init() (and thus by a
 * program load) and when the continued scan starts running.
 *
 * @param vm Pointer to VM instance
 * @return 0 on success, -1 if NULL
 */
int zplc_vm_resume(zplc_vm_t *vm);

/**
 * @brief Add a breakpoint at a program counter address.
 *
 * When the VM's PC reaches this address, execution will pause.
 *
 * @param vm Pointer to VM instance
 * @param pc Program counter address to break at
 * @return 0 on success, -1 if NULL, -2 if breakpoint table full, -3 if already exists
 */
int zplc_vm_add_breakpoint(zplc_vm_t *vm, uint16_t pc);

/**
 * @brief Remove a breakpoint at a program counter address.
 *
 * @param vm Pointer to VM instance
 * @param pc Program counter address to remove
 * @return 0 on success, -1 if NULL, -2 if not found
 */
int zplc_vm_remove_breakpoint(zplc_vm_t *vm, uint16_t pc);

/**
 * @brief Clear all breakpoints.
 *
 * @param vm Pointer to VM instance
 * @return 0 on success, -1 if NULL
 */
int zplc_vm_clear_breakpoints(zplc_vm_t *vm);

/**
 * @brief Get the number of active breakpoints.
 *
 * @param vm Pointer to VM instance
 * @return Number of breakpoints, or 0 if NULL
 */
uint8_t zplc_vm_get_breakpoint_count(const zplc_vm_t *vm);

/**
 * @brief Get a breakpoint address by index.
 *
 * @param vm Pointer to VM instance
 * @param index Index in breakpoint array (0 to count-1)
 * @return PC address of breakpoint, or 0xFFFF if invalid
 */
uint16_t zplc_vm_get_breakpoint(const zplc_vm_t *vm, uint8_t index);

/* ============================================================================
 * Shared Memory I/O Helpers
 * ============================================================================ */

/**
 * @brief Write a 32-bit value to IPI.
 *
 * @param offset Byte offset within IPI
 * @param value Value to write
 * @return 0 on success, -1 if out of bounds
 */
int zplc_ipi_write32(uint16_t offset, uint32_t value);

/**
 * @brief Write a 16-bit value to IPI.
 *
 * @param offset Byte offset within IPI
 * @param value Value to write
 * @return 0 on success, -1 if out of bounds
 */
int zplc_ipi_write16(uint16_t offset, uint16_t value);

/**
 * @brief Write an 8-bit value to IPI.
 *
 * @param offset Byte offset within IPI
 * @param value Value to write
 * @return 0 on success, -1 if out of bounds
 */
int zplc_ipi_write8(uint16_t offset, uint8_t value);

/**
 * @brief Read a 32-bit value from IPI.
 *
 * @param offset Byte offset within IPI
 * @return Value at offset, or 0 if out of bounds
 */
uint32_t zplc_ipi_read32(uint16_t offset);

/**
 * @brief Read a 16-bit value from IPI.
 *
 * @param offset Byte offset within IPI
 * @return Value at offset, or 0 if out of bounds
 */
uint16_t zplc_ipi_read16(uint16_t offset);

/**
 * @brief Read an 8-bit value from IPI.
 *
 * @param offset Byte offset within IPI
 * @return Value at offset, or 0 if out of bounds
 */
uint8_t zplc_ipi_read8(uint16_t offset);

/**
 * @brief Read a 32-bit value from OPI.
 *
 * @param offset Byte offset within OPI
 * @return Value at offset, or 0 if out of bounds
 */
uint32_t zplc_opi_read32(uint16_t offset);

/**
 * @brief Read a 16-bit value from OPI.
 *
 * @param offset Byte offset within OPI
 * @return Value at offset, or 0 if out of bounds
 */
uint16_t zplc_opi_read16(uint16_t offset);

/**
 * @brief Read an 8-bit value from OPI.
 *
 * @param offset Byte offset within OPI
 * @return Value at offset, or 0 if out of bounds
 */
uint8_t zplc_opi_read8(uint16_t offset);

/* ============================================================================
 * Force Override API
 * ============================================================================
 *
 * Runtime-owned force entries override raw memory writes for overlapping bytes.
 * VM stores honor forces automatically. External writers (shell, scheduler input
 * sync, debugger) should use zplc_force_write_bytes() so active forces are
 * re-applied deterministically.
 */

/**
 * @brief Set a forced byte range and apply it immediately.
 *
 * @param addr Absolute logical address
 * @param bytes Forced bytes buffer
 * @param size Number of bytes in the buffer
 * @return 0 on success, negative on error
 */
int zplc_force_set_bytes(uint16_t addr, const uint8_t *bytes, uint16_t size);

/**
 * @brief Clear the force entry that starts at the given address.
 *
 * @param addr Absolute logical address of the force entry
 * @return 0 on success, negative on error
 */
int zplc_force_clear(uint16_t addr);

/**
 * @brief Clear all active force entries.
 */
void zplc_force_clear_all(void);

/**
 * @brief Get the number of active force entries.
 *
 * @return Active entry count
 */
uint8_t zplc_force_get_count(void);

/**
 * @brief Get a force entry by index.
 *
 * @param index Force table index
 * @param addr Output absolute address
 * @param size Output byte count
 * @param bytes Output buffer receiving the stored bytes, or NULL to query
 *              metadata only when @p bytes_capacity is zero
 * @param bytes_capacity Capacity of @p bytes in bytes
 * @return 0 on success, negative on error
 */
int zplc_force_get(uint8_t index, uint16_t *addr, uint16_t *size, uint8_t *bytes, size_t bytes_capacity);

/**
 * @brief Write raw bytes then re-apply any overlapping force overrides.
 *
 * @param addr Absolute logical address
 * @param bytes Source bytes
 * @param size Number of bytes to write
 * @return 0 on success, negative on error
 */
int zplc_force_write_bytes(uint16_t addr, const uint8_t *bytes, uint16_t size);

/**
 * @brief Write one bit of a byte, whether a force holds the byte or not.
 *
 * The other bits stay as they are. On a held byte they stay as they would be
 * with no force, so a release does not leave the forced value in them: a caller
 * that reads the byte, changes the bit and writes the byte would.
 *
 * @param addr Absolute logical address of the byte
 * @param bit Bit number, 0 to 7
 * @param value 0 to clear the bit, any other value to set it
 * @return 0 on success, negative on error
 */
int zplc_force_write_bit(uint16_t addr, uint8_t bit, uint8_t value);

/**
 * @brief Exchange the forced bytes of the RETAIN region with what the program has there.
 *
 * Between two calls the region holds the values with no force, which is what a
 * retained record stores: a force ends with its session and is no value of the
 * program. The second call puts the forces back, and what was written to a
 * forced byte in between is what the program has there from then on. Call both
 * under the lock that keeps the scan and the forces out.
 */
void zplc_force_swap_retained(void);

/* ============================================================================
 * Thread-Safe Process Image Access (Phase 1.4.1+)
 * ============================================================================
 * 
 * Used by secondary threads (e.g. Modbus, MQTT) to read/write memory
 * without causing data races with the main PLC execution cycle.
 */

/**
 * @brief Lock the Process Image.
 *
 * Acquires a mutex or spinlock to protect memory regions.
 * Must be called before accessing IPI/OPI from external threads.
 *
 * @return 0 on success, negative on error or timeout
 */
int zplc_pi_lock(void);

/**
 * @brief Unlock the Process Image.
 *
 * Releases the lock acquired by zplc_pi_lock.
 */
void zplc_pi_unlock(void);

/* ============================================================================
 * Variable Tags API (Phase 1.4.1+)
 * ============================================================================
 */

/**
 * @brief Get the number of variable tags loaded.
 */
uint16_t zplc_core_get_tag_count(void);

/**
 * @brief Get a variable tag by index.
 * 
 * @param index Tag index (0 to count-1)
 * @return Pointer to tag entry, or NULL if out of bounds.
 */
const zplc_tag_entry_t *zplc_core_get_tag(uint16_t index);

/* ============================================================================
 * Legacy Singleton API (zplc_core_*)
 * ============================================================================
 * 
 * These functions use a default VM instance for backward compatibility.
 * Suitable for single-task applications.
 */

/**
 * @brief Get the ZPLC core version string.
 *
 * @return Version string in format "major.minor.patch"
 */
const char *zplc_core_version(void);

/**
 * @brief Initialize the ZPLC core.
 *
 * Initializes shared memory and default VM instance, and creates the
 * process-image lock.
 *
 * @return 0 on success, -1 when the process-image lock could not be created.
 *         In that case the memory and the VM are initialised but the runtime
 *         must not start: external threads cannot be synchronised with the
 *         scan. A later call tries again.
 */
int zplc_core_init(void);

/**
 * @brief Cold start: every variable of the program is initialised (RT-016).
 *
 * IPI, OPI, WORK and RETAIN are set to zero and the force table is emptied. The CODE region and the tags are the
 * program and are not touched. A program load is a cold start: zplc_core_load() and zplc_core_load_tasks() call
 * this before they publish the new program, so a new program never starts on the variables of the one it
 * replaced, on any runtime. A runtime that has a stored RETAIN record restores it after the load.
 */
void zplc_core_cold_start(void);

/**
 * @brief Warm start: the retentive variables are kept and the rest is initialised (RT-016).
 *
 * IPI, OPI and WORK are set to zero and the force table is emptied; RETAIN keeps its bytes. For a runtime that
 * restarts the program it already holds, after a reset, with its retained values valid.
 */
void zplc_core_warm_start(void);

/**
 * @brief Shutdown the ZPLC core.
 *
 * @return 0 on success
 */
int zplc_core_shutdown(void);

/**
 * @brief Load a .zplc binary program.
 *
 * @param binary Pointer to .zplc file contents
 * @param size Size of binary data
 * @param workspace Caller-owned verifier scratch
 * @param workspace_size Size of @p workspace in bytes
 * @return 0 on success, ZPLC_LOADER_* error otherwise
 *
 * On success this replaces the loaded program and resets process/work/retain
 * memory and forces to their safe initialized state before committing it.
 * On rejection it leaves the current core state intact. The artifact must not
 * overlap core-owned memory because the successful reset invalidates it.
 */
int zplc_core_load(const uint8_t *binary, size_t size, uint8_t *workspace, size_t workspace_size);

/**
 * @brief The safe value the loaded program declares for one digital output (RT-023).
 *
 * The declaration is part of the artifact (its SAFE segment): it is in force from the load that committed the
 * program until the program is replaced or the memory is initialised, whether the program is running, stopped,
 * paused or latched in a fault. An output the program declares nothing for is off in the safe state, unless the
 * board description says otherwise; the choice between the two is made in zplc_io_drive_safe() and nowhere else.
 *
 * @param offset byte offset of the output in the output image
 * @param bit    bit in that byte, 0 to 7
 * @param value  receives 0 or 1 when the program declares one; may be NULL
 * @return 1 when the program declares a value for this output, 0 when it does not
 */
int zplc_core_declared_safe(uint16_t offset, uint8_t bit, uint8_t *value);

/** @brief How many outputs the loaded program declares a safe value for; 0 when it declares none. */
uint32_t zplc_core_declared_safe_count(void);

/**
 * @brief Execute a single instruction.
 *
 * @return ZPLC_VM_OK on success, error code otherwise
 */
int zplc_core_step(void);

/**
 * @brief Run VM for a fixed number of instructions.
 *
 * @param max_instructions Maximum instructions (0 = unlimited)
 * @return Number of instructions executed, or negative error code
 */
int zplc_core_run(uint32_t max_instructions);

/**
 * @brief Run one complete PLC scan cycle.
 *
 * @return Number of instructions executed, or negative error code
 */
int zplc_core_run_cycle(void);

/**
 * @brief Get a read-only pointer to the default VM state.
 *
 * @return Pointer to VM state (legacy zplc_vm_state_t)
 * @deprecated Use zplc_vm_* API for new code
 */
const zplc_vm_state_t *zplc_core_get_state(void);

/**
 * @brief Get the current stack pointer.
 *
 * @return Stack pointer value
 */
uint16_t zplc_core_get_sp(void);

/**
 * @brief Get the current program counter.
 *
 * @return Program counter value
 */
uint16_t zplc_core_get_pc(void);

/**
 * @brief Get a value from the evaluation stack.
 *
 * @param index Stack index (0 = bottom)
 * @return Stack value
 */
uint32_t zplc_core_get_stack(uint16_t index);

/**
 * @brief Get the last error code.
 *
 * @return Error code
 */
int zplc_core_get_error(void);

/**
 * @brief Check if VM is halted.
 *
 * @return 1 if halted, 0 if running
 */
int zplc_core_is_halted(void);

/**
 * @brief Write to IPI (legacy).
 *
 * @param offset Byte offset
 * @param value 32-bit value
 * @return 0 on success
 */
int zplc_core_set_ipi(uint16_t offset, uint32_t value);

/**
 * @brief Write 16-bit to IPI (legacy).
 *
 * @param offset Byte offset
 * @param value 16-bit value
 * @return 0 on success
 */
int zplc_core_set_ipi16(uint16_t offset, uint16_t value);

/**
 * @brief Read from OPI (legacy).
 *
 * @param offset Byte offset
 * @return 32-bit value
 */
uint32_t zplc_core_get_opi(uint16_t offset);

/**
 * @brief Get pointer to default VM instance.
 *
 * Useful for transitioning code to instance-based API.
 *
 * @return Pointer to default VM
 */
zplc_vm_t *zplc_core_get_default_vm(void);

/* ============================================================================
 * Multi-Task Loading API
 * ============================================================================
 * 
 * Functions for loading programs with multiple tasks (TASK segment).
 */

/**
 * @brief Load tasks from a .zplc binary containing a TASK segment.
 *
 * Parses the TASK segment and populates an array of task definitions.
 * Also loads the code segment into shared memory.
 *
 * @param binary Pointer to .zplc file contents
 * @param size Size of binary data
 * @param tasks Output array to fill with task definitions
 * @param max_tasks Maximum number of tasks to load
 * @param workspace Caller-owned verifier scratch
 * @param workspace_size Size of @p workspace in bytes
 * @return Number of tasks loaded, or a ZPLC_LOADER_* error code
 */
int zplc_core_load_tasks(const uint8_t *binary, size_t size, zplc_task_def_t *tasks, uint8_t max_tasks, uint8_t *workspace,
                         size_t workspace_size);

/**
 * @brief Get entry point for a loaded task.
 *
 * @param task Pointer to task definition
 * @return Entry point offset in code segment
 */
static inline uint16_t zplc_task_get_entry(const zplc_task_def_t *task) { return task->entry_point; }

/**
 * @brief Get interval in microseconds for a task.
 *
 * @param task Pointer to task definition
 * @return Interval in microseconds
 */
static inline uint32_t zplc_task_get_interval_us(const zplc_task_def_t *task) { return task->interval_us; }

/**
 * @brief Get priority for a task.
 *
 * @param task Pointer to task definition
 * @return Priority (0 = highest)
 */
static inline uint8_t zplc_task_get_priority(const zplc_task_def_t *task) { return task->priority; }

#ifdef __cplusplus
}
#endif

#endif /* ZPLC_CORE_H */
