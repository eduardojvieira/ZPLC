# =============================================================================
# ZPLC Firmware - Zephyr Module CMakeLists.txt
# =============================================================================
# SPDX-License-Identifier: MIT
#
# This file is invoked by Zephyr's build system when ZPLC is used as a module.
# It registers the ZPLC library with Zephyr.
#
# Usage:
#   cd firmware && west build -b rpi_pico app
#
# =============================================================================

if(CONFIG_ZPLC)

  file(READ "${CMAKE_CURRENT_LIST_DIR}/../package.json" ZPLC_PACKAGE_JSON)
  string(JSON ZPLC_CORE_VERSION_STR ERROR_VARIABLE ZPLC_VERSION_ERROR GET "${ZPLC_PACKAGE_JSON}" version)
  set(ZPLC_SEMVER_PATTERN "^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)(-((0|[1-9][0-9]*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*)(\\.(0|[1-9][0-9]*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*))*))?$")
  if(NOT ZPLC_VERSION_ERROR STREQUAL "NOTFOUND" OR NOT ZPLC_CORE_VERSION_STR MATCHES "${ZPLC_SEMVER_PATTERN}")
    message(FATAL_ERROR "package.json must contain a valid ZPLC product semver version")
  endif()

  # What this image is: version, commit, board, ABI and the CONFIG_ZPLC_* options, as a generated header that the
  # shell reports (REL-023). The generator is shared with the host runtime build.
  include(${CMAKE_CURRENT_LIST_DIR}/../scripts/release/zplc_fw_identity.cmake)
  zplc_generate_fw_identity(
    OUT_DIR ${CMAKE_CURRENT_BINARY_DIR}/zplc_generated
    REPO_ROOT ${CMAKE_CURRENT_LIST_DIR}/..
    VERSION ${ZPLC_CORE_VERSION_STR}
    BOARD "${BOARD}"
  )

  zephyr_library_named(zplc)

  # VF-018: a warning in the ZPLC library is an error, as it is for the application (firmware/app/CMakeLists.txt) and
  # for every host target of the core (firmware/lib/zplc_core/CMakeLists.txt). The twister and board builds of the
  # pinned Zephyr revision print no compiler warning from these sources.
  zephyr_library_compile_options(-Werror)

  # Link-time optimization of the ZPLC library and of the application, and of nothing else (CONFIG_ZPLC_LTO). The
  # objects are fat (they hold the ordinary code as well as the intermediate form), so that ar and the link-level
  # checks of the build read them as before; the link, which runs the optimizer, is the only step that differs.
  # A test application that compiles files of the runtime into its own target calls zplc_target_lto() on it.
  if(CONFIG_ZPLC_LTO)
    zephyr_library_compile_options(-flto -ffat-lto-objects)
    zephyr_ld_options(-flto)
  endif()
  function(zplc_target_lto target)
    if(CONFIG_ZPLC_LTO)
      target_compile_options(${target} PRIVATE -flto -ffat-lto-objects)
    endif()
  endfunction()

  zephyr_library_compile_definitions(ZPLC_CORE_VERSION_STR="${ZPLC_CORE_VERSION_STR}")

  # Core VM sources (platform-independent C99)
  zephyr_library_sources(
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_core.c
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_comm_dispatch.c
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_program_store.c
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_exchange.c
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_sched_core.c
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_single_task.c
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_io_trace.c
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_failsafe.c
  )

  # Zephyr HAL implementation
  zephyr_library_sources(
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/hal/zephyr/zplc_hal_zephyr.c
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/hal/zephyr/zplc_verify_scratch_zephyr.c
  )

  # The board I/O table (IO-001, IO-002): one C file generated at build time from the board's entry in
  # firmware/app/boards/boards.json, or from the default alias profile for a target that has none. Adding a channel
  # to a board edits the JSON and the devicetree overlay, not C. ZPLC_IO_DESCRIPTION names one board entry to use
  # instead (a test, a board that is not in the manifest yet). The build fails when the description and the
  # devicetree disagree. The board target is "${BOARD}/${BOARD_QUALIFIERS}": Zephyr 4.4 sets BOARD_QUALIFIERS without
  # the leading slash ("rp2040" for rpi_pico/rp2040).
  if(NOT DEFINED ZPLC_IO_MANIFEST)
    set(ZPLC_IO_MANIFEST ${CMAKE_CURRENT_LIST_DIR}/app/boards/boards.json)
  endif()
  set(ZPLC_IO_GENERATOR ${CMAKE_CURRENT_LIST_DIR}/zephyr/scripts/gen_io_table.py)
  set(ZPLC_IO_LIBRARY ${CMAKE_CURRENT_LIST_DIR}/zephyr/scripts/zplc_boards.py)
  set(ZPLC_IO_DEFAULT_PROFILE ${CMAKE_CURRENT_LIST_DIR}/zephyr/io-default.json)
  set(ZPLC_IO_TABLE_C ${CMAKE_CURRENT_BINARY_DIR}/zplc_io_table.c)
  if(NOT DEFINED PYTHON_EXECUTABLE)
    set(PYTHON_EXECUTABLE ${Python3_EXECUTABLE})
  endif()
  if(DEFINED ZPLC_IO_DESCRIPTION)
    set(ZPLC_IO_GENERATOR_ARGS --description ${ZPLC_IO_DESCRIPTION})
    set(ZPLC_IO_INPUTS ${ZPLC_IO_DESCRIPTION})
  else()
    set(ZPLC_IO_GENERATOR_ARGS
      --manifest ${ZPLC_IO_MANIFEST}
      --zephyr-board "${BOARD}/${BOARD_QUALIFIERS}"
      --default-profile ${ZPLC_IO_DEFAULT_PROFILE})
    set(ZPLC_IO_INPUTS ${ZPLC_IO_MANIFEST} ${ZPLC_IO_DEFAULT_PROFILE})
  endif()
  add_custom_command(
    OUTPUT ${ZPLC_IO_TABLE_C}
    COMMAND ${PYTHON_EXECUTABLE} -B ${ZPLC_IO_GENERATOR} ${ZPLC_IO_GENERATOR_ARGS} --output ${ZPLC_IO_TABLE_C}
    DEPENDS ${ZPLC_IO_GENERATOR} ${ZPLC_IO_LIBRARY} ${ZPLC_IO_INPUTS}
    COMMENT "ZPLC: I/O table of ${BOARD}/${BOARD_QUALIFIERS}"
    VERBATIM
  )
  zephyr_library_sources(${ZPLC_IO_TABLE_C})
  zephyr_library_include_directories(
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/hal/zephyr
  )

  # Scheduler (optional - enabled via CONFIG_ZPLC_SCHEDULER)
  zephyr_library_sources_ifdef(CONFIG_ZPLC_SCHEDULER
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/hal/zephyr/zplc_scheduler_zephyr.c
  )

  # Reset cause, the record of a fault and the fatal-error handler (RT-019, RT-021)
  zephyr_library_sources(
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/hal/zephyr/zplc_failsafe_zephyr.c
  )

  # HIL Debug support (optional - enabled via CONFIG_ZPLC_HIL_DEBUG)
  zephyr_library_sources_ifdef(CONFIG_ZPLC_HIL_DEBUG
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_debug.c
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/hal/zephyr/zplc_hil_debug_zephyr.c
  )

  # The pin probe of the HIL image (CONFIG_ZPLC_HIL_PINS): never in a shipped image
  zephyr_library_sources_ifdef(CONFIG_ZPLC_HIL_PINS
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/hal/zephyr/zplc_hil_pins_zephyr.c
  )

  # RETAIN persistence (optional - enabled via CONFIG_ZPLC_RETAIN_PERSIST)
  zephyr_library_sources_ifdef(CONFIG_ZPLC_RETAIN_PERSIST
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_retain.c
  )

  # The framed device link protocol: codec, engine and the crypto of the authentication code (COM-019 to COM-021)
  zephyr_library_sources_ifdef(CONFIG_ZPLC_DEVICE_LINK
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_proto.c
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_proto_dev.c
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_sha256.c
  )
  # Plant I/O mode (LNK-012): the module the scheduler adapter and the device link port both reach
  zephyr_library_sources_ifdef(CONFIG_ZPLC_PLANT_IO
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_plant.c
  )
  zephyr_library_sources_ifdef(CONFIG_ZPLC_PROTO_SIGNATURE
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_sha512.c
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_ed25519.c
  )

  # ZPLC Loader (always included if ZPLC is enabled)
  zephyr_library_sources(
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/src/core/zplc_loader.c
  )

  # Include paths for library compilation
  zephyr_library_include_directories(
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/include
  )

  # Make headers available to applications
  zephyr_include_directories(
    ${CMAKE_CURRENT_LIST_DIR}/lib/zplc_core/include
    ${ZPLC_FW_IDENTITY_DIR}
  )

endif()
