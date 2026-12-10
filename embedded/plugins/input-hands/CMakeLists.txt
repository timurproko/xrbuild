cmake_minimum_required(VERSION 3.21)
project(app_input_hand_tracking LANGUAGES CXX)
foreach(variable XRB_PLUGIN_SDK XRB_CORE_THIRD_PARTY XRB_THIRD_PARTY XRB_PLUGIN_BIN_DIR)
  if(NOT DEFINED ${variable} OR "${${variable}}" STREQUAL "")
    message(FATAL_ERROR "Missing ${variable}; build through the panel or build.mjs with a selected writable workspace")
  endif()
endforeach()
foreach(required "${XRB_PLUGIN_SDK}/include/xrb_plugin.h" "${XRB_CORE_THIRD_PARTY}/nlohmann/nlohmann/json.hpp")
  if(NOT EXISTS "${required}")
    message(FATAL_ERROR "Missing ${required}; run `pnpm fetch-deps` in the core, build via the panel or pass XRB_PLUGIN_SDK and XRB_CORE_THIRD_PARTY explicitly")
  endif()
endforeach()
add_library(hand_tracking_core STATIC src/synthetic.cpp)
target_compile_features(hand_tracking_core PUBLIC cxx_std_17)
target_include_directories(hand_tracking_core PUBLIC src "${XRB_PLUGIN_SDK}/include" PRIVATE "${XRB_CORE_THIRD_PARTY}/nlohmann")
set_property(TARGET hand_tracking_core PROPERTY MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
add_library(app_input_hand_tracking SHARED src/plugin.cpp)
target_compile_definitions(app_input_hand_tracking PRIVATE XRB_PLUGIN_BUILD NOMINMAX)
target_link_libraries(app_input_hand_tracking PRIVATE hand_tracking_core)
set_property(TARGET app_input_hand_tracking PROPERTY MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
# Runs even when only payload metadata changed and the DLL does not need relinking.
add_custom_target(app_input_payload ALL
  COMMAND ${CMAKE_COMMAND} -E make_directory "${XRB_PLUGIN_BIN_DIR}"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "${CMAKE_CURRENT_SOURCE_DIR}/xrb-runtime.json" "${XRB_PLUGIN_BIN_DIR}/xrb-runtime.json"
  VERBATIM)
add_dependencies(app_input_hand_tracking app_input_payload)
add_custom_command(TARGET app_input_hand_tracking POST_BUILD
  COMMAND ${CMAKE_COMMAND} -E make_directory "${XRB_PLUGIN_BIN_DIR}"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "$<TARGET_FILE:app_input_hand_tracking>" "${XRB_PLUGIN_BIN_DIR}/"
  VERBATIM)
include(CTest)
if(BUILD_TESTING)
  add_executable(hand-tracking-tests tests/plugin_tests.cpp)
  target_compile_definitions(hand-tracking-tests PRIVATE NOMINMAX)
  target_link_libraries(hand-tracking-tests PRIVATE hand_tracking_core)
  set_property(TARGET hand-tracking-tests PROPERTY MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
  add_dependencies(hand-tracking-tests app_input_hand_tracking)
  add_test(NAME hand-tracking-tests COMMAND hand-tracking-tests "$<TARGET_FILE:app_input_hand_tracking>")
endif()
