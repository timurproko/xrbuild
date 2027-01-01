cmake_minimum_required(VERSION 3.21)
project(xrb_host LANGUAGES C CXX)

# XR Build host: shows a web app on a 3D display (or a window), with hands, through plugins.
# Fetched native dependencies come from .cache/native-deps/ (run `pnpm fetch-deps` first).

set(XRB_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/../.." CACHE PATH "Repository root")
set(XRB_THIRD_PARTY "${XRB_ROOT}/.cache/native-deps" CACHE PATH "Core native dependency root")
if(NOT EXISTS "${XRB_THIRD_PARTY}/nlohmann/nlohmann/json.hpp")
  message(FATAL_ERROR "Native dependencies not found in ${XRB_THIRD_PARTY} - run `pnpm fetch-deps` at the repo root")
endif()
set(THIRD_PARTY "${XRB_THIRD_PARTY}")
set(CEF_ROOT "${THIRD_PARTY}/cef")
if(NOT EXISTS "${CEF_ROOT}/cmake/FindCEF.cmake")
  message(FATAL_ERROR "CEF not found in ${CEF_ROOT} - run `pnpm fetch-deps` at the repo root")
endif()

# FFmpeg's LGPL shared build records and exports video. Its DLLs are delay-loaded, so a PC without them still runs the app and
# Video says why it is off (videorec::unavailable).
set(FFMPEG_ROOT "${THIRD_PARTY}/ffmpeg")
if(NOT EXISTS "${FFMPEG_ROOT}/include/libavcodec/avcodec.h")
  message(FATAL_ERROR "FFmpeg not found in ${FFMPEG_ROOT} - run `pnpm fetch-deps` at the repo root")
endif()
set(FFMPEG_LIBS avcodec avformat avutil)
file(GLOB FFMPEG_DLL_PATHS "${FFMPEG_ROOT}/bin/*.dll")
set(FFMPEG_DLL_LITERALS "")
foreach(lib ${FFMPEG_LIBS})
  file(GLOB dll_path "${FFMPEG_ROOT}/bin/${lib}-*.dll")
  list(LENGTH dll_path dll_count)
  if(NOT dll_count EQUAL 1)
    message(FATAL_ERROR "Expected one ${lib} DLL in ${FFMPEG_ROOT}/bin, found ${dll_count}")
  endif()
  get_filename_component(dll_name "${dll_path}" NAME)
  # The build ships MinGW-style import libraries, which the linker cannot delay-load; MSVC import libraries come from the DLLs' own export lists.
  get_filename_component(dll_stem "${dll_name}" NAME_WE)
  file(MAKE_DIRECTORY "${CMAKE_BINARY_DIR}/ffmpeg-imports")
  execute_process(COMMAND "${CMAKE_AR}" /nologo "/def:${FFMPEG_ROOT}/lib/${dll_stem}.def" /machine:x64 "/out:${CMAKE_BINARY_DIR}/ffmpeg-imports/${lib}.lib"
                  RESULT_VARIABLE lib_result OUTPUT_QUIET ERROR_VARIABLE lib_error)
  if(NOT lib_result EQUAL 0)
    message(FATAL_ERROR "Could not make the ${lib} import library: ${lib_error}")
  endif()
  list(APPEND FFMPEG_DLL_NAMES "${dll_name}")
  string(APPEND FFMPEG_DLL_LITERALS "L\"${dll_name}\",")
endforeach()
string(REGEX REPLACE ",$" "" FFMPEG_DLL_LITERALS "${FFMPEG_DLL_LITERALS}")
function(xrb_use_ffmpeg target)
  target_include_directories(${target} PRIVATE "${FFMPEG_ROOT}/include")
  target_link_directories(${target} PRIVATE "${CMAKE_BINARY_DIR}/ffmpeg-imports")
  target_link_libraries(${target} PRIVATE ${FFMPEG_LIBS} delayimp)
  target_compile_definitions(${target} PRIVATE "XRB_FFMPEG_DLLS=${FFMPEG_DLL_LITERALS}")
  foreach(dll ${FFMPEG_DLL_NAMES})
    target_link_options(${target} PRIVATE "/DELAYLOAD:${dll}")
  endforeach()
endfunction()

list(APPEND CMAKE_MODULE_PATH "${CEF_ROOT}/cmake")
find_package(CEF REQUIRED)
add_subdirectory(${CEF_LIBCEF_DLL_WRAPPER_PATH} libcef_dll_wrapper)
ADD_LOGICAL_TARGET("libcef_lib" "${CEF_LIB_DEBUG}" "${CEF_LIB_RELEASE}")
# The plugin ABI (one C header): the only thing the core shares with its plugins.
set(XRB_PLUGIN_SDK "${CMAKE_CURRENT_SOURCE_DIR}/../plugin-sdk")
# Acquisition reservation helper also has a standalone, CEF-free configure entry.
add_subdirectory("${CMAKE_CURRENT_SOURCE_DIR}/../provider-session" provider-session)
add_subdirectory("${CMAKE_CURRENT_SOURCE_DIR}/../mesh-supervisor" mesh-supervisor)

set(HOST_SOURCES
  src/main.cpp
  src/delivered_input.cpp
  src/packaged_mesh.cpp
  src/mesh_page_bridge.cpp
  src/recorded_input_session.cpp
  src/recorded_input_bridge.cpp
  src/recorded_mouse.cpp
  src/prerequisite_contract.cpp
  src/prerequisite_runner.cpp
  src/prerequisite_store.cpp
  src/prerequisite_dialog.cpp
  src/prerequisite_lifecycle.cpp
  src/log.cpp
  src/args.cpp
  src/presenter.cpp
  src/app_scheme.cpp
  src/host_channel.cpp
  src/debug_topics.cpp
  src/machine_topics.cpp
  src/machine_counters_win.cpp
  src/machine_drives_win.cpp
  src/host_info.cpp
  src/app_icon.cpp
  src/status_report.cpp
  src/plugins.cpp
  src/providers.cpp
  src/builtin_providers.cpp
  src/builtin_placement.cpp
  src/builtin_inputs.cpp
  src/host_config.cpp
  src/hand_recording.cpp
  src/video_recorder.cpp
)
add_executable(app-host ${HOST_SOURCES} src/host.manifest src/app.rc)
SET_EXECUTABLE_TARGET_PROPERTIES(app-host)
target_compile_features(app-host PRIVATE cxx_std_20)
target_compile_definitions(app-host PRIVATE UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN _WIN32_WINNT=0x0A00
  JSON_DIAGNOSTICS=1)  # own nlohmann namespace: see src/json_util.h
target_include_directories(app-host PRIVATE src "${XRB_PLUGIN_SDK}/include" "${THIRD_PARTY}/nlohmann")
add_dependencies(app-host libcef_dll_wrapper)
xrb_use_ffmpeg(app-host)
target_link_libraries(app-host PRIVATE
  libcef_lib libcef_dll_wrapper ${CEF_STANDARD_LIBS}
  d3d11 dxgi d3dcompiler ws2_32 bcrypt windowscodecs ole32 dxgi advapi32 pdh userenv comdlg32 winmm)
add_dependencies(app-host xrb-acquisition xrb-provider-session xrb-provider-supervisor xrb-mesh-supervisor mesh-supervisor)
# GUI subsystem (entry still main()): a console exe opens a terminal window for itself and for
# every CEF sub-process (same exe) when a station agent starts it. Logs go to the log file.
set_target_properties(app-host PROPERTIES LINK_FLAGS "/SUBSYSTEM:WINDOWS /ENTRY:mainCRTStartup")
# Symbols and a map file in Release too: crash offsets in field logs can be resolved.
target_compile_options(app-host PRIVATE /Zi)
target_link_options(app-host PRIVATE /DEBUG /OPT:REF /OPT:ICF /MAP /PDBALTPATH:app-host.pdb)
include("${CMAKE_CURRENT_SOURCE_DIR}/../cmake/PortableArtifacts.cmake")
if(XRB_PORTABLE_PATHS)
  foreach(portable_target app-host libcef_dll_wrapper)
    xrb_portable_artifact(${portable_target})
  endforeach()
else()
# Preserve the explicit source-local development configuration.
get_filename_component(PORTABLE_CORE_ROOT "${XRB_ROOT}" ABSOLUTE)
get_filename_component(PORTABLE_DEPS_ROOT "${THIRD_PARTY}" ABSOLUTE)
file(TO_NATIVE_PATH "${PORTABLE_CORE_ROOT}" PORTABLE_CORE_ROOT)
file(TO_NATIVE_PATH "${PORTABLE_DEPS_ROOT}" PORTABLE_DEPS_ROOT)
foreach(portable_target app-host libcef_dll_wrapper)
  target_compile_options(${portable_target} PRIVATE /experimental:deterministic
    "/pathmap:${PORTABLE_CORE_ROOT}=runtime-src"
    "/pathmap:${PORTABLE_DEPS_ROOT}=runtime-deps")
endforeach()
endif()

set(HOST_OUT "$<TARGET_FILE_DIR:app-host>")
COPY_FILES(app-host "${CEF_BINARY_FILES}" "${CEF_BINARY_DIR}" "${HOST_OUT}")
COPY_FILES(app-host "${CEF_RESOURCE_FILES}" "${CEF_RESOURCE_DIR}" "${HOST_OUT}")
# FFmpeg's libraries and the two programs the panel runs (a clip's check and a saved clip's decode) sit together beside the host: a program finds
# the libraries in its own folder, whatever folder or PATH it is started from. The licence and the source notice go in `ffmpeg/`. This is
# a target that runs on every build, since LINK_DEPENDS is honoured only by the Ninja and Makefile generators and a changed notice must
# reach the packaged folder under Visual Studio as well.
set(FFMPEG_NOTICE "${CMAKE_CURRENT_SOURCE_DIR}/FFMPEG-NOTICE.txt")
add_custom_target(ffmpeg-runtime
  COMMAND ${CMAKE_COMMAND} -E make_directory "${HOST_OUT}/ffmpeg"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different ${FFMPEG_DLL_PATHS} "${FFMPEG_ROOT}/bin/ffmpeg.exe" "${FFMPEG_ROOT}/bin/ffprobe.exe" "${HOST_OUT}"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "${FFMPEG_ROOT}/LICENSE.txt" "${FFMPEG_NOTICE}" "${HOST_OUT}/ffmpeg"
  VERBATIM)
add_dependencies(app-host ffmpeg-runtime)
add_custom_command(TARGET app-host POST_BUILD
  # The host's own default page; the test pages live in tests/<name>/ as projects.
  COMMAND ${CMAKE_COMMAND} -E copy_if_different
          "${CMAKE_CURRENT_SOURCE_DIR}/testpages/sbs.html" "${HOST_OUT}/testpages/sbs.html"
  VERBATIM)

# Unit tests for the host's pure functions (path mapping, coordinate frames).
add_executable(host-tests tests/host_tests.cpp src/app_scheme.cpp src/app_icon.cpp src/log.cpp src/args.cpp src/host_channel.cpp src/debug_topics.cpp src/machine_topics.cpp src/machine_drives_win.cpp src/status_report.cpp src/plugins.cpp
  src/providers.cpp src/builtin_providers.cpp src/builtin_placement.cpp src/builtin_inputs.cpp src/host_config.cpp src/hand_recording.cpp src/video_recorder.cpp src/recorded_input_session.cpp src/recorded_mouse.cpp
  "${XRB_PLUGIN_SDK}/tests/abi_check.c")
# The ABI check is plain C11: it proves xrb_plugin.h compiles as C.
set_source_files_properties("${XRB_PLUGIN_SDK}/tests/abi_check.c" PROPERTIES COMPILE_OPTIONS "/std:c11")
SET_EXECUTABLE_TARGET_PROPERTIES(host-tests)
target_compile_features(host-tests PRIVATE cxx_std_20)
target_compile_definitions(host-tests PRIVATE UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN JSON_DIAGNOSTICS=1)
target_include_directories(host-tests PRIVATE src "${XRB_PLUGIN_SDK}/include" "${THIRD_PARTY}/nlohmann")
add_dependencies(host-tests libcef_dll_wrapper)
xrb_use_ffmpeg(host-tests)
target_link_libraries(host-tests PRIVATE libcef_lib libcef_dll_wrapper ${CEF_STANDARD_LIBS} ws2_32 bcrypt windowscodecs ole32 advapi32 dxgi)
set_target_properties(host-tests PROPERTIES LINK_FLAGS "/SUBSYSTEM:CONSOLE")
add_dependencies(host-tests app-host)  # runs from the same folder as libcef.dll

# Pure managed-document policy; also exercised by host-tests, without enabling a replay lane.
add_executable(recorded-input-authority-tests tests/recorded_input_authority_tests.cpp)
target_compile_features(recorded-input-authority-tests PRIVATE cxx_std_20)
add_executable(package-storage-tests tests/package_storage_tests.cpp src/host_config.cpp src/log.cpp)
target_compile_features(package-storage-tests PRIVATE cxx_std_20)
target_compile_options(package-storage-tests PRIVATE /EHsc)
target_compile_definitions(package-storage-tests PRIVATE UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN JSON_DIAGNOSTICS=1)
target_include_directories(package-storage-tests PRIVATE src "${THIRD_PARTY}/nlohmann")
target_link_libraries(package-storage-tests PRIVATE shell32 ole32 uuid)

# Frame-rate governor and page-frame pacer (CEF-free headers); also exercised by host-tests.
add_executable(frame-governor-tests tests/frame_governor_tests.cpp)
target_compile_features(frame-governor-tests PRIVATE cxx_std_20)
target_compile_options(frame-governor-tests PRIVATE /EHsc)
target_compile_definitions(frame-governor-tests PRIVATE NOMINMAX)

# Pure managed mouse replay policy (CEF-free); the real sink is covered by recorded-input-cef-tests.
add_executable(recorded-mouse-tests tests/recorded_mouse_tests.cpp src/recorded_mouse.cpp)
target_compile_features(recorded-mouse-tests PRIVATE cxx_std_20)
target_compile_options(recorded-mouse-tests PRIVATE /EHsc)
target_compile_definitions(recorded-mouse-tests PRIVATE JSON_DIAGNOSTICS=1)
target_include_directories(recorded-mouse-tests PRIVATE src "${THIRD_PARTY}/nlohmann")

# Shared per-kind transaction bookkeeping, including bounded cleanup after core-lane loss (CEF-free).
add_executable(recorded-lane-tests tests/recorded_lane_tests.cpp src/recorded_mouse.cpp src/recorded_hands.cpp)
target_compile_features(recorded-lane-tests PRIVATE cxx_std_20)
target_compile_options(recorded-lane-tests PRIVATE /EHsc)
target_compile_definitions(recorded-lane-tests PRIVATE JSON_DIAGNOSTICS=1)
target_include_directories(recorded-lane-tests PRIVATE src "${THIRD_PARTY}/nlohmann")

add_executable(recorded-hands-tests tests/recorded_hands_tests.cpp src/recorded_hands.cpp)
target_compile_features(recorded-hands-tests PRIVATE cxx_std_20)
target_compile_options(recorded-hands-tests PRIVATE /EHsc)
target_compile_definitions(recorded-hands-tests PRIVATE JSON_DIAGNOSTICS=1)
target_include_directories(recorded-hands-tests PRIVATE src "${THIRD_PARTY}/nlohmann")

add_executable(mesh-admission-tests ../mesh-admission-tests/main.cpp)
target_compile_features(mesh-admission-tests PRIVATE cxx_std_20)
target_compile_definitions(mesh-admission-tests PRIVATE JSON_DIAGNOSTICS=1)
target_include_directories(mesh-admission-tests PRIVATE src "${THIRD_PARTY}/nlohmann")

add_executable(mesh-page-tests ../mesh-admission-tests/cef_main.cpp src/delivered_input.cpp src/mesh_page_bridge.cpp src/host_info.cpp src/host_channel.cpp src/debug_topics.cpp src/log.cpp src/packaged_mesh.cpp src/recorded_input_session.cpp src/recorded_input_bridge.cpp src/recorded_mouse.cpp
  src/prerequisite_dialog.cpp src/prerequisite_contract.cpp src/prerequisite_runner.cpp src/prerequisite_store.cpp src/prerequisite_lifecycle.cpp)
SET_EXECUTABLE_TARGET_PROPERTIES(mesh-page-tests)
target_compile_features(mesh-page-tests PRIVATE cxx_std_20)
target_compile_definitions(mesh-page-tests PRIVATE UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN JSON_DIAGNOSTICS=1)
target_include_directories(mesh-page-tests PRIVATE src "${THIRD_PARTY}/nlohmann" "${XRB_PLUGIN_SDK}/include")
target_link_libraries(mesh-page-tests PRIVATE libcef_lib libcef_dll_wrapper ${CEF_STANDARD_LIBS} ws2_32 bcrypt ole32 comdlg32 userenv advapi32)
add_dependencies(mesh-page-tests app-host)
set_target_properties(mesh-page-tests PROPERTIES LINK_FLAGS "/SUBSYSTEM:CONSOLE")
# Focused recorded-input CEF fixture: no app-host/provider dependency and no production test flags.
add_executable(recorded-input-cef-tests tests/recorded_input_cef_main.cpp src/delivered_input.cpp src/recorded_input_bridge.cpp src/recorded_mouse.cpp src/recorded_input_session.cpp
  src/mesh_page_bridge.cpp src/host_info.cpp src/host_channel.cpp src/debug_topics.cpp src/log.cpp
  src/prerequisite_dialog.cpp src/prerequisite_contract.cpp src/prerequisite_runner.cpp src/prerequisite_store.cpp src/prerequisite_lifecycle.cpp)
SET_EXECUTABLE_TARGET_PROPERTIES(recorded-input-cef-tests)
target_compile_features(recorded-input-cef-tests PRIVATE cxx_std_20)
target_compile_options(recorded-input-cef-tests PRIVATE /EHsc)
target_compile_definitions(recorded-input-cef-tests PRIVATE UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN _WIN32_WINNT=0x0A00 JSON_DIAGNOSTICS=1)
target_include_directories(recorded-input-cef-tests PRIVATE src "${THIRD_PARTY}/nlohmann" "${XRB_PLUGIN_SDK}/include")
target_link_libraries(recorded-input-cef-tests PRIVATE libcef_lib libcef_dll_wrapper ${CEF_STANDARD_LIBS} ws2_32 bcrypt ole32 comdlg32 userenv advapi32)
set_target_properties(recorded-input-cef-tests PROPERTIES LINK_FLAGS "/SUBSYSTEM:CONSOLE")
COPY_FILES(recorded-input-cef-tests "${CEF_BINARY_FILES}" "${CEF_BINARY_DIR}" "$<TARGET_FILE_DIR:recorded-input-cef-tests>")
COPY_FILES(recorded-input-cef-tests "${CEF_RESOURCE_FILES}" "${CEF_RESOURCE_DIR}" "$<TARGET_FILE_DIR:recorded-input-cef-tests>")

add_executable(mesh-prerequisite-tests ../mesh-admission-tests/gate_main.cpp
  src/prerequisite_contract.cpp src/prerequisite_lifecycle.cpp src/prerequisite_runner.cpp src/prerequisite_store.cpp)
target_compile_features(mesh-prerequisite-tests PRIVATE cxx_std_20)
target_compile_definitions(mesh-prerequisite-tests PRIVATE UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN _WIN32_WINNT=0x0A00 JSON_DIAGNOSTICS=1)
target_include_directories(mesh-prerequisite-tests PRIVATE src "${THIRD_PARTY}/nlohmann")
target_link_libraries(mesh-prerequisite-tests PRIVATE bcrypt userenv ole32 advapi32 ws2_32)

# Actual delivered-document source, driven only by this isolated windowless fixture.
add_executable(delivered-input-tests ../delivered-input-tests/main.cpp src/delivered_input.cpp src/status_report.cpp src/host_info.cpp src/mesh_page_bridge.cpp src/recorded_input_session.cpp src/recorded_input_bridge.cpp src/recorded_mouse.cpp
  src/app_scheme.cpp src/host_channel.cpp src/debug_topics.cpp src/log.cpp src/packaged_mesh.cpp
  src/prerequisite_dialog.cpp src/prerequisite_contract.cpp src/prerequisite_runner.cpp src/prerequisite_store.cpp src/prerequisite_lifecycle.cpp)
SET_EXECUTABLE_TARGET_PROPERTIES(delivered-input-tests)
target_compile_features(delivered-input-tests PRIVATE cxx_std_20)
target_compile_definitions(delivered-input-tests PRIVATE UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN JSON_DIAGNOSTICS=1)
target_include_directories(delivered-input-tests PRIVATE src "${THIRD_PARTY}/nlohmann" "${XRB_PLUGIN_SDK}/include")
target_link_libraries(delivered-input-tests PRIVATE libcef_lib libcef_dll_wrapper ${CEF_STANDARD_LIBS} ws2_32 bcrypt ole32 comdlg32 userenv advapi32 imm32)
add_dependencies(delivered-input-tests app-host)
set_target_properties(delivered-input-tests PROPERTIES LINK_FLAGS "/SUBSYSTEM:CONSOLE")

# Both compiled native kinds share the same bridge in production and every CEF fixture.
foreach(recorded_target app-host mesh-page-tests recorded-input-cef-tests delivered-input-tests)
  target_sources(${recorded_target} PRIVATE src/recorded_hands.cpp)
endforeach()

# Real CEF/native-picker harness; test authority is compiled out of the host.
add_executable(prerequisite-dialog-tests ../prerequisite-tests/dialog.cpp src/prerequisite_dialog.cpp src/prerequisite_contract.cpp src/prerequisite_runner.cpp src/prerequisite_store.cpp src/prerequisite_lifecycle.cpp)
SET_EXECUTABLE_TARGET_PROPERTIES(prerequisite-dialog-tests)
target_compile_features(prerequisite-dialog-tests PRIVATE cxx_std_20)
target_compile_definitions(prerequisite-dialog-tests PRIVATE UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN _WIN32_WINNT=0x0A00 JSON_DIAGNOSTICS=1 PREREQUISITE_TESTING)
target_include_directories(prerequisite-dialog-tests PRIVATE src "${THIRD_PARTY}/nlohmann")
target_link_libraries(prerequisite-dialog-tests PRIVATE libcef_lib libcef_dll_wrapper ${CEF_STANDARD_LIBS} bcrypt ole32 comdlg32 userenv advapi32)
add_dependencies(prerequisite-dialog-tests app-host)

# Focused package-owned mesh lifecycle checks, also invoked by the real package fixture.
add_executable(packaged-mesh-tests ../packaged-mesh-tests/main.cpp src/packaged_mesh.cpp)
add_executable(mesh-fixture ../packaged-mesh-tests/main.cpp)
foreach(mesh_test packaged-mesh-tests mesh-fixture)
  target_compile_features(${mesh_test} PRIVATE cxx_std_20)
  target_compile_definitions(${mesh_test} PRIVATE UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN _WIN32_WINNT=0x0A00 JSON_DIAGNOSTICS=1)
  target_include_directories(${mesh_test} PRIVATE src "${THIRD_PARTY}/nlohmann")
  target_link_libraries(${mesh_test} PRIVATE ws2_32 bcrypt winhttp)
  add_dependencies(${mesh_test} mesh-supervisor)
endforeach()
add_dependencies(packaged-mesh-tests mesh-fixture mesh-supervisor-test)
target_compile_definitions(packaged-mesh-tests PRIVATE PACKAGED_MESH_TESTING "PACKAGED_MESH_FIXTURES=\"${CMAKE_CURRENT_SOURCE_DIR}/../packaged-mesh-tests/fixtures\"")
target_compile_definitions(mesh-fixture PRIVATE MESH_FIXTURE_ONLY)
xrb_portable_artifact(mesh-fixture ALWAYS)
target_link_options(mesh-fixture PRIVATE /PDBALTPATH:mesh-fixture.pdb)

add_library(app_test_legacy SHARED "${XRB_PLUGIN_SDK}/tests/legacy_plugin.c")
set_target_properties(app_test_legacy PROPERTIES RUNTIME_OUTPUT_DIRECTORY_RELEASE "${CMAKE_BINARY_DIR}/Release/test-plugins/legacy"
  RUNTIME_OUTPUT_DIRECTORY_DEBUG "${CMAKE_BINARY_DIR}/Debug/test-plugins/legacy")
add_dependencies(host-tests app_test_legacy)

# Test plugins (C, DLL CRT): <out>\test-plugins\<name>\app_test_<name>.dll, found by host-tests.
foreach(tp "input;1;tinput;1" "display;2;tdisplay;1" "platform;3;tplatform;1" "oldabi;1;oldabi;99")
  list(GET tp 0 tp_id)
  list(GET tp 1 tp_role)
  list(GET tp 2 tp_name)
  list(GET tp 3 tp_major)
  set(tp_target app_test_${tp_id})
  add_library(${tp_target} SHARED "${XRB_PLUGIN_SDK}/tests/test_plugin.c")
  target_include_directories(${tp_target} PRIVATE "${XRB_PLUGIN_SDK}/include")
  target_compile_definitions(${tp_target} PRIVATE TP_ROLE=${tp_role} TP_NAME="${tp_name}" TP_ABI_MAJOR=${tp_major} _CRT_SECURE_NO_WARNINGS)
  set_property(TARGET ${tp_target} PROPERTY MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>DLL")
  set_target_properties(${tp_target} PROPERTIES RUNTIME_OUTPUT_DIRECTORY_RELEASE "${CMAKE_BINARY_DIR}/Release/test-plugins/${tp_id}"
                                                RUNTIME_OUTPUT_DIRECTORY_DEBUG "${CMAKE_BINARY_DIR}/Debug/test-plugins/${tp_id}")
  add_dependencies(host-tests ${tp_target})
endforeach()
