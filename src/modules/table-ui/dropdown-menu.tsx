import { useState } from 'react'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import Button from '@mui/material/Button'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'

export type MenuItemSpec = {
  disabled?: boolean
  label: string
  onClick: () => void
}

/** A text button with a menu of actions ("Строки", "Столбцы"); the menu closes after a choice. */
export const DropdownMenu = ({
  items,
  label,
}: {
  items: MenuItemSpec[]
  label: string
}) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <Button
        color="inherit"
        endIcon={<ArrowDropDownIcon />}
        onClick={(event) => setAnchor(event.currentTarget)}
        size="small"
        sx={{ textTransform: 'none' }}
      >
        {label}
      </Button>
      <Menu anchorEl={anchor} onClose={() => setAnchor(null)} open={!!anchor}>
        {items.map((item) => (
          <MenuItem
            disabled={item.disabled}
            key={item.label}
            onClick={() => {
              item.onClick()
              setAnchor(null)
            }}
          >
            {item.label}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}
