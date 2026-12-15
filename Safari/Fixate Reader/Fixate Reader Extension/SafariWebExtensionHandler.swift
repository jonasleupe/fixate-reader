//
//  SafariWebExtensionHandler.swift
//  Fixate Reader Extension
//
//  The extension does not use native messaging (its manifest doesn't request
//  "nativeMessaging"), so this handler is never reached in practice. If it is,
//  it answers with nothing and, unlike Xcode's template, never logs or echoes
//  the message, which could contain page content.
//

import SafariServices

class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {

    func beginRequest(with context: NSExtensionContext) {
        context.completeRequest(returningItems: [], completionHandler: nil)
    }

}
