cmake_minimum_required(VERSION 3.10)
project(mosquitto_bridge)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# find lib libmosquitto and system libcurl
find_package(PkgConfig REQUIRED)
pkg_check_modules(LIBMOSQUITTO REQUIRED libmosquitto)
pkg_check_modules(LIBCURL REQUIRED libcurl)

# complile to Shared Library (.so)
file(GLOB SRC_FILES
    "${CMAKE_CURRENT_SOURCE_DIR}/src/*.cpp"
)
add_library(mosquitto_bridge MODULE ${SRC_FILES})
# target_compile_options(mosquitto_bridge PRIVATE -Wall -Wextra -pedantic-errors)

# Include header
target_include_directories(mosquitto_bridge PRIVATE 
    ${CMAKE_CURRENT_SOURCE_DIR}/include
    ${LIBCURL_INCLUDE_DIRS}
)

# Link lib
target_link_libraries(mosquitto_bridge PRIVATE 
    ${LIBCURL_LIBRARIES}
)

# remove prefix lib --> file mosquitto_bridge.so
set_target_properties(mosquitto_bridge PROPERTIES PREFIX "")