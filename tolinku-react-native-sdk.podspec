require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

# The iOS native part of @tolinku/react-native-sdk: Tolinku Stamp's Paste button
# and its clipboard checks (ios/TolinkuStamp.m). Autolinked by the React Native
# CLI and by Expo dev builds; everything else in the package is JavaScript.
Pod::Spec.new do |s|
  s.name         = "tolinku-react-native-sdk"
  s.version      = package["version"]
  s.summary      = "Tolinku Stamp for React Native: exact deferred deep linking on iPhone."
  s.homepage     = "https://tolinku.com/docs"
  s.license      = package["license"]
  s.authors      = package["author"]
  s.platforms    = { :ios => "13.4" }
  s.source       = { :git => "https://github.com/tolinku/react-native-sdk.git", :tag => "v#{s.version}" }
  s.source_files = "ios/**/*.{h,m}"

  if respond_to?(:install_modules_dependencies, true)
    install_modules_dependencies(s)
  else
    s.dependency "React-Core"
  end
end
