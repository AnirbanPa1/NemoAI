const { withAppBuildGradle } = require('expo/config-plugins');

const marker = 'Nemo CMake path limit';
const androidBlock = 'android {';
const defaultConfig = '    defaultConfig {';
const windowsStaging = `
    if (System.getProperty("os.name").toLowerCase(java.util.Locale.ROOT).contains("windows")) {
        externalNativeBuild {
            cmake {
                buildStagingDirectory file("../../../../.cxx")
            }
        }
    }`;
const windowsArguments = `
        // ${marker}
        if (System.getProperty("os.name").toLowerCase(java.util.Locale.ROOT).contains("windows")) {
            externalNativeBuild {
                cmake {
                    arguments "-DCMAKE_OBJECT_PATH_MAX=250"
                }
            }
        }`;

module.exports = function withWindowsCmake(config) {
  return withAppBuildGradle(config, result => {
    const { contents, language } = result.modResults;
    if (contents.includes(marker)) return result;
    if (language !== 'groovy' || !contents.includes(defaultConfig) || !contents.includes(androidBlock)) {
      throw new Error('Nemo could not configure the Windows CMake path limit in app/build.gradle.');
    }
    result.modResults.contents = contents
      .replace(androidBlock, androidBlock + windowsStaging)
      .replace(defaultConfig, defaultConfig + windowsArguments);
    return result;
  });
};
