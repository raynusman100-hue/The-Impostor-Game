/**
 * Adopts the iOS scene life cycle. Apps built with Xcode 27 that don't are
 * stopped by iOS 27 at launch, and Expo SDK 54's template doesn't.
 *
 * The codemagic.yaml ios-testflight workflow adds this plugin to app.json before
 * `expo prebuild`; it is not in app.json so other builds are unaffected.
 * Remove it after upgrading to Expo SDK 58, which handles this itself.
 */
const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

const MARKER = '// with-scene-lifecycle';

// How the SDK 54 AppDelegate template creates the window and starts React Native.
const WINDOW_BLOCK =
  /#if os\(iOS\) \|\| os\(tvOS\)\r?\n\s*window = UIWindow\(frame: UIScreen\.main\.bounds\)\r?\n\s*factory\.startReactNative\([^)]*\)\r?\n#endif/;

const SCENE_DELEGATE = `
${MARKER}
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  private var appDelegate: AppDelegate? {
    UIApplication.shared.delegate as? AppDelegate
  }

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene,
      let appDelegate = appDelegate,
      let factory = appDelegate.reactNativeFactory
    else { return }

    // A link that launches the app arrives here instead of in the launch options.
    var launchOptions: [UIApplication.LaunchOptionsKey: Any] = [:]
    if let url = connectionOptions.urlContexts.first?.url {
      launchOptions[.url] = url
      _ = appDelegate.application(UIApplication.shared, open: url, options: [:])
    } else if let activity = connectionOptions.userActivities.first {
      if let url = activity.webpageURL { launchOptions[.url] = url }
      _ = appDelegate.application(
        UIApplication.shared, continue: activity, restorationHandler: { _ in })
    }

    let window = UIWindow(windowScene: windowScene)
    self.window = window
    // Libraries still look for the window on the app delegate.
    appDelegate.window = window
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions.isEmpty ? nil : launchOptions)
  }

  // iOS sends these to the scene instead of the app delegate; pass them on so
  // Expo modules, Google Sign-In and React Native linking keep receiving them.
  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    for context in URLContexts {
      var options: [UIApplication.OpenURLOptionsKey: Any] = [:]
      if let source = context.options.sourceApplication { options[.sourceApplication] = source }
      _ = appDelegate?.application(UIApplication.shared, open: context.url, options: options)
    }
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    _ = appDelegate?.application(
      UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
  }

  func sceneDidBecomeActive(_ scene: UIScene) {
    appDelegate?.applicationDidBecomeActive(UIApplication.shared)
  }

  func sceneWillResignActive(_ scene: UIScene) {
    appDelegate?.applicationWillResignActive(UIApplication.shared)
  }

  func sceneWillEnterForeground(_ scene: UIScene) {
    appDelegate?.applicationWillEnterForeground(UIApplication.shared)
  }

  func sceneDidEnterBackground(_ scene: UIScene) {
    appDelegate?.applicationDidEnterBackground(UIApplication.shared)
  }
}
`;

function adoptScenes(source) {
  if (source.includes(MARKER)) return source;
  if (!WINDOW_BLOCK.test(source)) {
    throw new Error(
      'with-scene-lifecycle: AppDelegate.swift no longer matches the Expo SDK 54 template. ' +
        'Update this plugin, or remove it if Expo now adopts the scene life cycle itself.'
    );
  }
  return (
    source.replace(WINDOW_BLOCK, '// SceneDelegate (below) creates the window and starts React Native.') +
    SCENE_DELEGATE
  );
}

module.exports = function withSceneLifecycle(config) {
  config = withInfoPlist(config, (mod) => {
    mod.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
          },
        ],
      },
    };
    return mod;
  });
  return withAppDelegate(config, (mod) => {
    mod.modResults.contents = adoptScenes(mod.modResults.contents);
    return mod;
  });
};
