import { Component } from "react";
import { AppState } from "react-native";

export class LegacyScreen extends Component {
  componentDidMount() {
    AppState.addEventListener("change", () => this.forceUpdate());
  }
  render() {
    return null;
  }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
