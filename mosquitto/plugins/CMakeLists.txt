cmake_minimum_required(VERSION 3.10)
project(mosquitto_disconnect_plugin C)

set(CMAKE_C_STANDARD 99)
set(CMAKE_C_STANDARD_REQUIRED ON)

# find lib libmosquitto and system libcurl
find_package(PkgConfig REQUIRED)
pkg_check_modules(LIBMOSQUITTO REQUIRED libmosquitto)
pkg_check_modules(LIBCURL REQUIRED libcurl)

# complile to Shared Library (.so)
add_library(disconnect_plugin MODULE plugin.c hash_table.c)

# Include header
target_include_directories(disconnect_plugin PRIVATE 
    ${CMAKE_CURRENT_SOURCE_DIR}/include
    ${LIBCURL_INCLUDE_DIRS}
)

# Link lib
target_link_libraries(disconnect_plugin PRIVATE 
    ${LIBCURL_LIBRARIES}
)

# remove prefix lib --> file disconnect_plugin.so
set_target_properties(disconnect_plugin PROPERTIES PREFIX "")