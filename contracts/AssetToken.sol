// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721URIStorage} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";

/// @title AssetToken
/// @notice Demo ERC-721 for tokenized real-world asset records.
///         Anyone can mint; the user's wallet must sign. This is not legal title.
contract AssetToken is ERC721URIStorage {
    uint256 private _nextId;

    event AssetMinted(uint256 indexed tokenId, address indexed to, string tokenURI);

    constructor() ERC721("Tokenized Asset", "TASSET") {}

    function mint(address to, string memory uri) external returns (uint256) {
        require(to != address(0), "zero address");
        require(bytes(uri).length > 0, "empty uri");

        uint256 tokenId = ++_nextId;
        _safeMint(to, tokenId);
        _setTokenURI(tokenId, uri);
        emit AssetMinted(tokenId, to, uri);
        return tokenId;
    }

    function nextId() external view returns (uint256) {
        return _nextId;
    }
}
