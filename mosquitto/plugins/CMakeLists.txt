cmake_minimum_required(VERSION 3.10)
project(mosquitto_bridge C)

set(CMAKE_C_STANDARD 99)
set(CMAKE_C_STANDARD_REQUIRED ON)

# find lib libmosquitto and system libcurl
find_package(PkgConfig REQUIRED)
pkg_check_modules(LIBMOSQUITTO REQUIRED libmosquitto)
pkg_check_modules(LIBCURL REQUIRED libcurl)

# complile to Shared Library (.so)
file(GLOB SRC_FILES "src/*.c")
add_library(mosquitto_bridge MODULE ${SRC_FILES})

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