import SwiftUI

@main
struct AletschLiveApp: App {
    var body: some Scene {
        WindowGroup {
            WebAppView(url: URL(string: "https://mauritsreijnen97.github.io/Apps/aletsch-live/")!)
                .ignoresSafeArea()
                .background(Color("LaunchRed"))
        }
    }
}
